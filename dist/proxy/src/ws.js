// === WebSocket Handling ===
// Manages WS connections, per-client conversation tracking, and broadcasting.

const { lsInstances } = require('./config');
const { getInstanceForCascade } = require('./poller');

const viewers = new Set();
const globalViewers = new Set(); // clients that want ALL events (Live Logs)
const clientConvMap = new Map(); // Map<ws, convId> — per-client conversation tracking

function setupWebSocket(wss, { ensureCached, stepCache }) {
    wss.on('connection', (ws, req) => {
        const authKey = process.env.AUTH_KEY || '';
        const ip = req.socket.remoteAddress || '';
        const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

        // Auth check via URL query param (simple, proven approach)
        const url = new URL(req.url, `http://${req.headers.host}`);
        const clientKey = url.searchParams.get('_t') || '';
        const authorized = !authKey || isLocal || clientKey === authKey;

        if (!authorized) {
            console.log('[WS] unauthorized connection attempt');
            ws.close(4401, 'Unauthorized');
            return;
        }

        ws.isAlive = true; // dead client detection
        viewers.add(ws);

        // Send initial status
        ws.send(JSON.stringify({ type: 'status', detected: lsInstances.length > 0, port: lsInstances[0]?.port || null }));

        // Native WS pong frame received — mark client as alive
        ws.on('pong', () => { ws.isAlive = true; });

        ws.on('message', async (raw) => {
            try {
                const msg = JSON.parse(raw.toString());

                // App-level ping → reply pong (keeps Cloudflare Tunnel alive)
                if (msg.type === 'ping') {
                    ws.isAlive = true;
                    sendToOne(ws, { type: 'pong', ts: Date.now() });
                    return;
                }
                if (msg.type === 'set_conversation') {
                    clientConvMap.set(ws, msg.conversationId);
                    console.log(`[WS] set_conversation → ${msg.conversationId?.substring(0, 8)}, clients: ${clientConvMap.size}`);
                    await ensureCached(msg.conversationId, getInstanceForCascade(msg.conversationId));
                    const cache = stepCache[msg.conversationId];
                    sendToOne(ws, {
                        type: 'steps_init',
                        conversationId: msg.conversationId,
                        steps: cache ? cache.steps : [],
                        baseIndex: cache ? (cache.baseIndex || 0) : 0,
                        stepCount: cache ? (cache.stepCount || 0) : 0,
                    });
                    console.log(`[WS] steps_init → ${cache ? cache.steps.length : 0} steps (base: ${cache?.baseIndex || 0}, count: ${cache?.stepCount || 0}) for ${msg.conversationId?.substring(0, 8)}`);
                } else if (msg.type === 'subscribe_all') {
                    // Live Logs mode: receive all broadcasts regardless of conversation
                    globalViewers.add(ws);
                    console.log(`[WS] subscribe_all — global viewers: ${globalViewers.size}`);
                } else if (msg.type === 'app_log') {
                    // Frontend error/log forwarding — rebroadcast to all Live Logs viewers
                    broadcastToGlobal({ ...msg, ts: msg.ts || Date.now() });
                } else if (msg.type === 'orch_toggle') {
                    // Orchestrator mode toggle
                    const orchestrator = require('./orchestrator');
                    const enabled = orchestrator.toggleEnabled(!!msg.enabled);
                    broadcastAll({ type: 'orch_toggle', enabled });
                } else if (msg.type === 'orch_submit') {
                    // Submit task to orchestrator
                    const orchestrator = require('./orchestrator');
                    const result = orchestrator.submit(msg.task, { type: 'ws', ws });
                    sendToOne(ws, { type: 'orch_submit_result', ...result });
                } else if (msg.type === 'orch_approve') {
                    const orchestrator = require('./orchestrator');
                    sendToOne(ws, { type: 'orch_approve_result', ...orchestrator.approve(msg.orchId) });
                } else if (msg.type === 'orch_reject') {
                    const orchestrator = require('./orchestrator');
                    sendToOne(ws, { type: 'orch_reject_result', ...orchestrator.reject(msg.orchId) });
                } else if (msg.type === 'orch_cancel') {
                    const orchestrator = require('./orchestrator');
                    sendToOne(ws, { type: 'orch_cancel_result', ...orchestrator.cancel(msg.orchId) });
                } else if (msg.type === 'orch_status') {
                    const orchestrator = require('./orchestrator');
                    sendToOne(ws, {
                        type: 'orch_status',
                        enabled: orchestrator.isEnabled(),
                        sessions: orchestrator.listSessions(),
                    });
                }
            } catch (e) { }
        });

        ws.on('close', () => {
            viewers.delete(ws);
            globalViewers.delete(ws);
            clientConvMap.delete(ws);
        });
    });

    // Server-side heartbeat: native WS ping frames every 25s
    // + dead client cleanup (terminate clients that didn't respond to previous ping)
    const heartbeatInterval = setInterval(() => {
        wss.clients.forEach(ws => {
            if (ws.isAlive === false) {
                // Client didn't respond to previous ping — terminate
                viewers.delete(ws);
                globalViewers.delete(ws);
                clientConvMap.delete(ws);
                return ws.terminate();
            }
            ws.isAlive = false;
            try { ws.ping(); } catch { /* ignore */ }
        });
    }, 25000);

    // Cleanup interval on server close
    wss.on('close', () => clearInterval(heartbeatInterval));
}

function sendToOne(ws, data) {
    if (ws.readyState === 1) ws.send(JSON.stringify(data));
}

function broadcast(data, targetConvId) {
    const msg = JSON.stringify(data);
    const sent = new Set();
    // Send to viewers watching this specific conversation
    viewers.forEach(v => {
        if (v.readyState !== 1) return;
        if (targetConvId && clientConvMap.get(v) !== targetConvId) return;
        v.send(msg);
        sent.add(v);
    });
    // Also send to global viewers (Live Logs — all cascades)
    // Skip clients that already received via per-conversation match above
    globalViewers.forEach(v => {
        if (v.readyState !== 1) return;
        if (sent.has(v)) return;
        v.send(msg);
    });
}

// Broadcast to ALL connected viewers (no conversation filter)
function broadcastAll(data) {
    const msg = JSON.stringify(data);
    viewers.forEach(v => {
        if (v.readyState === 1) v.send(msg);
    });
}

// Broadcast to global viewers only (Live Logs subscribers — for app_log events)
function broadcastToGlobal(data) {
    const msg = JSON.stringify(data);
    globalViewers.forEach(v => {
        if (v.readyState === 1) v.send(msg);
    });
}

module.exports = { setupWebSocket, sendToOne, broadcast, broadcastAll, broadcastToGlobal };
