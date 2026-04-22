// === API Gateway ===
// OpenAI-compatible REST API for external tools (OpenClaw, LangChain, n8n, etc.)
// All requests go through Antigravity IDE (LS instance) — never bypasses Google auth.
//
// Endpoints:
//   POST /v1/chat/completions  — OpenAI-compatible chat (streaming + non-streaming)
//   GET  /v1/models            — List available "models"
//   GET  /v1/gateway/sessions  — List active sessions (admin)
//   DELETE /v1/gateway/sessions — Clear all sessions (admin)
//
// Auth: API key via `Authorization: Bearer <key>` or `X-API-Key: <key>`
// Enable: Settings → gateway.enabled = true, gateway.apiKey = 'sk-...'

const { startCascade, sendMessage: cascadeSend } = require('./cascade');
const orchestrator = require('./orchestrator');
const { waitAndExtractResponse } = require('./cascade-relay');
const { getStepCountAndStatus } = require('./step-cache');
const { getFirstActiveInstance } = require('./detector');

// ── Session Manager ──────────────────────────────────────────────────────────
// Lightweight in-memory map: conversationId → cascade state
// No disk persistence — restart proxy = fresh sessions (intentionally lightweight)

const sessions = new Map();
const DEFAULT_TTL = 30 * 60 * 1000; // 30 minutes
const MAX_SESSIONS = 5;
const CLEANUP_INTERVAL = 5 * 60 * 1000; // 5 minutes

let cleanupTimer = null;

function startCleanup(ttlMs) {
    if (cleanupTimer) return;
    cleanupTimer = setInterval(() => {
        const now = Date.now();
        const ttl = ttlMs || DEFAULT_TTL;
        for (const [id, session] of sessions) {
            if (now - session.lastUsedAt > ttl) {
                sessions.delete(id);
                console.log(`[Gateway] Session expired: ${id}`);
            }
        }
    }, CLEANUP_INTERVAL);
    cleanupTimer.unref(); // Don't keep process alive
}

function stopCleanup() {
    if (cleanupTimer) { clearInterval(cleanupTimer); cleanupTimer = null; }
}

/**
 * Get or create a cascade session.
 * @param {string} conversationId — client-provided ID (or auto-generated)
 * @param {object} inst — LS instance to route to
 * @returns {Promise<{cascadeId: string, isNew: boolean}>}
 */
async function getOrCreateSession(conversationId, inst) {
    // Existing session — verify cascade still exists
    if (sessions.has(conversationId)) {
        const session = sessions.get(conversationId);
        session.lastUsedAt = Date.now();

        // Check if cascade is still alive
        try {
            const info = await getStepCountAndStatus(session.cascadeId, (m, b) => require('./api').callApi(m, b, inst));
            const status = info.status || '';
            const isDone = status === 'CASCADE_RUN_STATUS_DONE' || status === 'CASCADE_RUN_STATUS_COMPLETED';
            if (!isDone) {
                return { cascadeId: session.cascadeId, isNew: false, stepCount: info.stepCount || 0 };
            }
            // Cascade finished — create new one
            console.log(`[Gateway] Cascade ${session.cascadeId.substring(0, 8)} finished — creating new`);
        } catch {
            // Status check failed — cascade may be gone, create new
        }
    }

    // Check session limit
    if (sessions.size >= MAX_SESSIONS && !sessions.has(conversationId)) {
        // Evict oldest session
        let oldest = null, oldestId = null;
        for (const [id, s] of sessions) {
            if (!oldest || s.lastUsedAt < oldest.lastUsedAt) { oldest = s; oldestId = id; }
        }
        if (oldestId) sessions.delete(oldestId);
    }

    // Create new cascade
    const cascadeId = await startCascade(inst);
    sessions.set(conversationId, {
        cascadeId,
        createdAt: Date.now(),
        lastUsedAt: Date.now(),
        lastStepIndex: -1,
    });

    return { cascadeId, isNew: true, stepCount: 0 };
}

// ── Auth Middleware ───────────────────────────────────────────────────────────

function gatewayAuth(req, res, next) {
    const { getSettings } = require('./config');
    const settings = getSettings();
    const gw = settings.gateway || {};

    // Check if gateway is enabled
    if (!gw.enabled) {
        return res.status(403).json({
            error: { message: 'API gateway is not enabled. Enable it in Settings → Gateway.', type: 'invalid_request_error' }
        });
    }

    // Check API key
    const apiKey = gw.apiKey || '';
    if (!apiKey) {
        return res.status(403).json({
            error: { message: 'Gateway API key is not configured. Set it in Settings → Gateway.', type: 'invalid_request_error' }
        });
    }

    // Extract key from request
    const authHeader = req.headers['authorization'] || '';
    const xApiKey = req.headers['x-api-key'] || '';
    const providedKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : xApiKey;

    if (!providedKey || providedKey !== apiKey) {
        return res.status(401).json({
            error: { message: 'Invalid API key', type: 'authentication_error' }
        });
    }

    next();
}

// ── Route Handlers ───────────────────────────────────────────────────────────

function setupGatewayRoutes(app) {
    const { getSettings } = require('./config');

    // Start session cleanup
    startCleanup();

    // ── POST /v1/chat/completions ─────────────────────────────────────────
    app.post('/v1/chat/completions', gatewayAuth, async (req, res) => {
        const startTime = Date.now();
        try {
            const { messages, stream = false, conversation_id, model } = req.body || {};

            // Validate messages
            if (!messages || !Array.isArray(messages) || messages.length === 0) {
                return res.status(400).json({
                    error: { message: 'messages array is required and must not be empty', type: 'invalid_request_error' }
                });
            }

            // Extract last user message
            const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
            if (!lastUserMsg || !lastUserMsg.content) {
                return res.status(400).json({
                    error: { message: 'No user message found in messages array', type: 'invalid_request_error' }
                });
            }

            // ── Orchestrator auto-routing ─────────────────────────────────────
            if (orchestrator.isEnabled()) {
                const classification = orchestrator.localClassify(lastUserMsg.content);
                if (classification === 'complex' || classification === 'uncertain') {
                    const inst = getFirstActiveInstance();
                    if (inst) {
                        try {
                            const result = orchestrator.submit(lastUserMsg.content, { inst });
                            if (result.routed) {
                                return res.json({
                                    id: `chatcmpl-orch-${result.orchId.substring(0, 8)}`,
                                    object: 'chat.completion',
                                    created: Math.floor(Date.now() / 1000),
                                    model: 'orchestrator',
                                    choices: [{
                                        index: 0,
                                        message: {
                                            role: 'assistant',
                                            content: `⚡ Orchestrator activated — session #${result.orchId.substring(0, 8)} (${result.session?.state || 'PLANNING'})\n` +
                                                `${result.session?.subtasks?.length || 0} subtasks planned. Use /v1/orchestrator/status to monitor.`,
                                        },
                                        finish_reason: 'stop',
                                    }],
                                    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
                                    _orchestrator: { orchId: result.orchId, state: result.session?.state },
                                });
                            }
                        } catch (e) {
                            console.log(`[Gateway] Orchestrator submit failed, falling back to cascade: ${e.message}`);
                        }
                    }
                }
            }

            // Resolve LS instance (must have IDE running)
            const inst = getFirstActiveInstance();
            if (!inst) {
                return res.status(503).json({
                    error: { message: 'Antigravity IDE is not running. Start the IDE first.', type: 'server_error' }
                });
            }

            // Get or create session
            const convId = conversation_id || `auto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const { cascadeId, isNew, stepCount } = await getOrCreateSession(convId, inst);
            const sid = cascadeId.substring(0, 8);

            console.log(`[Gateway] ${isNew ? 'New' : 'Reuse'} cascade ${sid} for conv ${convId.substring(0, 16)}`);

            // Resolve the actual model to use
            // Priority: request model > gateway defaultModel > IDE auto-select
            const gwSettings = getSettings().gateway || {};
            let resolvedModel = model;
            if (!model || model === 'antigravity') {
                resolvedModel = gwSettings.defaultModel || undefined;
            }

            // Determine mode from model name
            const mode = (resolvedModel && resolvedModel.includes('planning')) ? 'planning' : 'conversational';

            // Send message to cascade — pass modelId so IDE uses the selected model
            await cascadeSend(cascadeId, lastUserMsg.content, {
                inst,
                mode,
                modelId: resolvedModel || undefined,
            });

            // Model name echoed in response (OpenAI spec)
            const responseModel = resolvedModel || model || 'antigravity';

            // Get session for tracking
            const session = sessions.get(convId);
            const fromStepIndex = session ? session.lastStepIndex : -1;

            if (stream) {
                // ── SSE Streaming ──────────────────────────────────────
                res.setHeader('Content-Type', 'text/event-stream');
                res.setHeader('Cache-Control', 'no-cache');
                res.setHeader('Connection', 'keep-alive');
                res.setHeader('X-Accel-Buffering', 'no');

                const completionId = `chatcmpl-${sid}-${Date.now()}`;

                // Send initial chunk
                res.write(`data: ${JSON.stringify({
                    id: completionId,
                    object: 'chat.completion.chunk',
                    model: responseModel,
                    choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }]
                })}\n\n`);

                // Wait for response
                const result = await waitAndExtractResponse(cascadeId, {
                    inst,
                    fromStepIndex,
                    timeoutMs: 300000, // 5 minutes
                    log: (type, msg) => console.log(`[Gateway/stream] ${msg}`),
                });

                if (result.text) {
                    // Update session
                    if (session) {
                        session.lastStepIndex = result.stepIndex;
                        session.lastUsedAt = Date.now();
                    }

                    // Send content in chunks (split by paragraphs for natural streaming feel)
                    const chunks = splitIntoChunks(result.text);
                    for (const chunk of chunks) {
                        res.write(`data: ${JSON.stringify({
                            id: completionId,
                            object: 'chat.completion.chunk',
                            model: responseModel,
                            choices: [{ index: 0, delta: { content: chunk }, finish_reason: null }]
                        })}\n\n`);
                    }

                    // Send finish
                    res.write(`data: ${JSON.stringify({
                        id: completionId,
                        object: 'chat.completion.chunk',
                        model: responseModel,
                        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
                    })}\n\n`);
                } else {
                    // No content — send error chunk
                    res.write(`data: ${JSON.stringify({
                        id: completionId,
                        object: 'chat.completion.chunk',
                        model: responseModel,
                        choices: [{ index: 0, delta: { content: '[No response from Antigravity agent]' }, finish_reason: 'stop' }]
                    })}\n\n`);
                }

                res.write('data: [DONE]\n\n');
                res.end();

            } else {
                // ── Non-streaming ──────────────────────────────────────
                const result = await waitAndExtractResponse(cascadeId, {
                    inst,
                    fromStepIndex,
                    timeoutMs: 300000, // 5 minutes
                    log: (type, msg) => console.log(`[Gateway] ${msg}`),
                });

                // Update session
                if (session && result.text) {
                    session.lastStepIndex = result.stepIndex;
                    session.lastUsedAt = Date.now();
                }

                const content = result.text || '[No response from Antigravity agent]';
                const completionId = `chatcmpl-${sid}-${Date.now()}`;
                const created = Math.floor(Date.now() / 1000);

                res.json({
                    id: completionId,
                    object: 'chat.completion',
                    created,
                    model: responseModel,
                    system_fingerprint: `ag-${sid}`,
                    choices: [{
                        index: 0,
                        message: { role: 'assistant', content },
                        logprobs: null,
                        finish_reason: 'stop',
                    }],
                    usage: {
                        prompt_tokens: 0,
                        completion_tokens: 0,
                        total_tokens: 0,
                    },
                });
            }

        } catch (e) {
            console.error('[Gateway] Error:', e.message);
            res.status(500).json({
                error: { message: `Internal error: ${e.message}`, type: 'server_error' }
            });
        }
    });

    // ── GET /v1/models ────────────────────────────────────────────────────
    // Returns real IDE models from GetCascadeModelConfigData
    app.get('/v1/models', gatewayAuth, async (req, res) => {
        try {
            const { callApi } = require('./api');
            const inst = getFirstActiveInstance();

            // Fallback if IDE not running
            if (!inst) {
                return res.json({ object: 'list', data: [{
                    id: 'antigravity', object: 'model',
                    created: Math.floor(Date.now() / 1000),
                    owned_by: 'antigravity-remote',
                }] });
            }

            const data = await callApi('GetCascadeModelConfigData', {}, inst);
            const now = Math.floor(Date.now() / 1000);

            const models = (data.clientModelConfigs || []).map(m => {
                const id = m.modelOrAlias?.model || m.modelOrAlias?.alias || 'unknown';
                return {
                    id,
                    object: 'model',
                    created: now,
                    owned_by: 'antigravity-remote',
                };
            });

            // Prepend generic 'antigravity' alias (uses gateway default or IDE auto)
            models.unshift({
                id: 'antigravity', object: 'model', created: now,
                owned_by: 'antigravity-remote',
            });

            res.json({ object: 'list', data: models });
        } catch (e) {
            console.error('[Gateway] /v1/models error:', e.message);
            res.json({ object: 'list', data: [{
                id: 'antigravity', object: 'model',
                created: Math.floor(Date.now() / 1000),
                owned_by: 'antigravity-remote',
            }] });
        }
    });

    // ── GET /v1/gateway/sessions ──────────────────────────────────────────
    app.get('/v1/gateway/sessions', gatewayAuth, (req, res) => {
        const list = [];
        for (const [id, s] of sessions) {
            list.push({
                conversation_id: id,
                cascade_id: s.cascadeId,
                created_at: new Date(s.createdAt).toISOString(),
                last_used_at: new Date(s.lastUsedAt).toISOString(),
                last_step_index: s.lastStepIndex,
            });
        }
        res.json({ sessions: list, count: list.length, max: MAX_SESSIONS });
    });

    // ── DELETE /v1/gateway/sessions ───────────────────────────────────────
    app.delete('/v1/gateway/sessions', gatewayAuth, (req, res) => {
        const count = sessions.size;
        sessions.clear();
        res.json({ cleared: count });
    });

    // ── Orchestrator Endpoints ────────────────────────────────────────────

    app.get('/v1/orchestrator/status', gatewayAuth, (req, res) => {
        res.json({
            enabled: orchestrator.isEnabled(),
            config: orchestrator.getOrchestratorConfig(),
            activeSessions: orchestrator.listSessions()
                .filter(s => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(s.state)),
        });
    });

    app.post('/v1/orchestrator/submit', gatewayAuth, async (req, res) => {
        const { task } = req.body || {};
        if (!task) return res.status(400).json({ error: 'task is required' });
        if (!orchestrator.isEnabled()) return res.status(400).json({ error: 'Orchestrator is OFF' });
        const inst = getFirstActiveInstance();
        if (!inst) return res.status(503).json({ error: 'No IDE instance available' });
        try {
            const result = orchestrator.submit(task, { inst });
            res.json(result);
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.post('/v1/orchestrator/:id/approve', gatewayAuth, (req, res) => {
        const inst = getFirstActiveInstance();
        const result = orchestrator.approve(req.params.id, { inst });
        result.error ? res.status(400).json(result) : res.json(result);
    });

    app.post('/v1/orchestrator/:id/reject', gatewayAuth, (req, res) => {
        const result = orchestrator.reject(req.params.id);
        result.error ? res.status(400).json(result) : res.json(result);
    });

    app.post('/v1/orchestrator/:id/cancel', gatewayAuth, (req, res) => {
        const result = orchestrator.cancel(req.params.id);
        result.error ? res.status(400).json(result) : res.json(result);
    });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Split text into natural chunks for SSE streaming.
 * Splits by double newline (paragraphs), keeping chunks reasonable size.
 */
function splitIntoChunks(text, maxChunkSize = 200) {
    if (!text) return [];
    // Split by paragraphs first
    const paragraphs = text.split(/\n\n+/);
    const chunks = [];
    for (const para of paragraphs) {
        if (para.length <= maxChunkSize) {
            chunks.push(para + '\n\n');
        } else {
            // Split long paragraphs by sentences
            const sentences = para.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) || [para];
            let current = '';
            for (const sentence of sentences) {
                if (current.length + sentence.length > maxChunkSize && current) {
                    chunks.push(current);
                    current = '';
                }
                current += sentence;
            }
            if (current) chunks.push(current + '\n\n');
        }
    }
    return chunks;
}

module.exports = { setupGatewayRoutes, stopCleanup };
