// === Orchestrator Mode: Smart Toggle ===
// Toggleable mode that decomposes complex tasks into parallel subtasks via wave-based execution.
// When OFF → zero overhead, all messages go direct to cascade.
// When ON → localClassify() routes simple messages direct, complex messages through orchestrator pipeline.
const { getSettings, saveSettings } = require('./config');
const { startCascade, sendMessage } = require('./cascade');
const { broadcastAll } = require('./ws');
const { runPlanner } = require('./orchestrator-planner');
const { WaveEngine } = require('./orchestrator-wave');

// --- Smart Classify (server-side, 0 tokens) ---
// Returns: 'direct' | 'complex' | 'uncertain'
function localClassify(message) {
    if (!message || typeof message !== 'string') return 'direct';

    const len = message.length;
    const lines = message.split('\n').length;
    const multiStepMarkers = (message.match(/(and then|also|plus|after that|next|then |tiếp|rồi|thêm|và |sau đó)/gi) || []).length;

    // Short, single-line messages → always direct
    if (len < 150 && lines < 3 && multiStepMarkers === 0) return 'direct';

    // Question patterns → direct (no orchestration needed)
    if (/^(what|why|how|explain|tell|show|list|describe|can you|is there|are there|where|when|who)/i.test(message)) return 'direct';

    // Multi-step keywords → complex
    if (multiStepMarkers >= 2) return 'complex';
    if (lines >= 5 && len > 300) return 'complex';

    // "Build/create/implement" + substantial content → complex
    if (/^(build|create|implement|refactor|redesign|migrate|set up|setup)/i.test(message) && len > 200) return 'complex';

    // Medium-length with some complexity signals → uncertain (let AI decide)
    if (len > 300 || multiStepMarkers >= 1) return 'uncertain';

    return 'direct';
}

// --- Orchestration Session ---
// States: IDLE → PLANNING → AWAITING_APPROVAL → EXECUTING → PHASE_COMPLETE → REVIEWING → COMPLETED | FAILED | CANCELLED
class OrchestratorSession {
    constructor(id, task, channel) {
        this.id = id;
        this.task = task;              // original user task
        this.channel = channel;        // { type: 'ws'|'discord'|'telegram'|'gateway', ... }
        this.state = 'IDLE';
        this.plan = null;              // parsed subtask plan (from planner)
        this.subtasks = [];            // array of subtask objects
        this.waves = [];               // computed wave groups
        this.currentWave = 0;
        this.results = [];             // completed subtask results
        this.deferredIssues = [];      // issues deferred after max retries
        this.plannerCascadeId = null;
        this.subCascadeIds = new Map(); // taskId → cascadeId
        this.createdAt = Date.now();
        this.updatedAt = Date.now();
        this.error = null;
    }

    setState(newState) {
        const prevState = this.state;
        this.state = newState;
        this.updatedAt = Date.now();
        console.log(`[Orchestrator] Session ${this.id.substring(0, 8)}: ${prevState} → ${newState}`);
        this._broadcast({ type: 'orch_state', orchId: this.id, state: newState, prevState });
    }

    toJSON() {
        return {
            id: this.id,
            state: this.state,
            task: this.task.substring(0, 200),
            subtasks: this.subtasks.map(st => ({
                id: st.id,
                name: st.name,
                state: st.state || 'pending',
                files: st.files,
                dependsOn: st.dependsOn,
            })),
            currentWave: this.currentWave,
            totalWaves: this.waves.length,
            deferredCount: this.deferredIssues.length,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            error: this.error,
        };
    }

    _broadcast(data) {
        try { broadcastAll(data); } catch { /* WS not ready */ }
    }
}

// --- Session Manager ---
const sessions = new Map(); // orchId → OrchestratorSession
const activeEngines = new Map(); // orchId → WaveEngine

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}

function isEnabled() {
    const settings = getSettings();
    return !!(settings.orchestrator && settings.orchestrator.enabled);
}

function getOrchestratorConfig() {
    const settings = getSettings();
    return {
        enabled: false,
        maxSubtasks: 8,
        maxParallel: 3,
        autoApprove: false,
        subtaskTimeout: 300000,   // 5 min
        maxAutoFix: 3,
        stuckStepLimit: 20,
        ...((settings.orchestrator) || {}),
    };
}

function toggleEnabled(enabled) {
    saveSettings({ orchestrator: { enabled: !!enabled } });
    console.log(`[Orchestrator] Mode ${enabled ? 'ON' : 'OFF'}`);
    return isEnabled();
}

// Submit a new orchestration task
function submit(task, channel) {
    if (!isEnabled()) {
        return { routed: false, reason: 'orchestrator_disabled' };
    }

    const classification = localClassify(task);

    // Direct messages bypass orchestrator entirely
    if (classification === 'direct') {
        return { routed: false, reason: 'classified_direct', classification };
    }

    // Complex or uncertain → create orchestration session
    const id = generateId();
    const session = new OrchestratorSession(id, task, channel);
    sessions.set(id, session);

    console.log(`[Orchestrator] New session ${id.substring(0, 8)}: classification=${classification}, task="${task.substring(0, 80)}..."`);

    session.setState('PLANNING');

    // Trigger planner async (don't block submit response)
    _runPlannerAsync(session).catch(err => {
        console.error(`[Orchestrator] Planner failed for ${id}:`, err);
        session.error = err.message || 'Planner failed';
        session.setState('FAILED');
    });

    return { routed: true, orchId: id, classification, session: session.toJSON() };
}

// Internal: async planner execution
async function _runPlannerAsync(session) {
    const settings = getSettings();
    const workspace = settings.defaultWorkspaceRoot || '';

    const planResult = await runPlanner(session.task, workspace);

    if (planResult.error) {
        session.error = planResult.error;
        session.setState('FAILED');
        return;
    }

    session.subtasks = planResult.subtasks;
    session.plannerCascadeId = planResult.cascadeId;
    session.plan = planResult;

    // Broadcast plan to all clients
    session._broadcast({
        type: 'orch_plan',
        orchId: session.id,
        subtasks: session.subtasks,
        fallback: !!planResult.fallback,
        validationErrors: planResult.validationErrors || [],
    });

    const config = getOrchestratorConfig();
    if (config.autoApprove) {
        session.setState('EXECUTING');
        _runWaveAsync(session).catch(err => {
            session.error = err.message;
            session.setState('FAILED');
        });
    } else {
        session.setState('AWAITING_APPROVAL');
    }
}

// Internal: async wave execution
async function _runWaveAsync(session) {
    const config = getOrchestratorConfig();
    const engine = new WaveEngine(session, config);
    activeEngines.set(session.id, engine);

    try {
        const result = await engine.execute();
        activeEngines.delete(session.id);

        session.results = result.results || [];

        // Check for deferred issues
        if (session.deferredIssues.length > 0) {
            session.setState('REVIEWING');
        } else {
            session.setState('COMPLETED');
        }

        // Broadcast completion
        session._broadcast({
            type: 'orch_complete',
            orchId: session.id,
            results: session.results,
            deferred: session.deferredIssues,
        });
    } catch (e) {
        activeEngines.delete(session.id);
        throw e;
    }
}

// Get session by ID
function getSession(orchId) {
    return sessions.get(orchId) || null;
}

// List all active sessions
function listSessions() {
    return Array.from(sessions.values())
        .filter(s => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(s.state))
        .map(s => s.toJSON());
}

// Approve a plan
function approve(orchId) {
    const session = sessions.get(orchId);
    if (!session || session.state !== 'AWAITING_APPROVAL') {
        return { error: 'Session not awaiting approval' };
    }
    session.setState('EXECUTING');
    _runWaveAsync(session).catch(err => {
        session.error = err.message;
        session.setState('FAILED');
    });
    return { ok: true, session: session.toJSON() };
}

// Reject a plan
function reject(orchId) {
    const session = sessions.get(orchId);
    if (!session || session.state !== 'AWAITING_APPROVAL') {
        return { error: 'Session not awaiting approval' };
    }
    session.setState('CANCELLED');
    return { ok: true };
}

// Cancel an active orchestration
function cancel(orchId) {
    const session = sessions.get(orchId);
    if (!session) return { error: 'Session not found' };
    if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(session.state)) {
        return { error: 'Session already terminated' };
    }
    session.setState('CANCELLED');
    // Abort running wave engine if exists
    const engine = activeEngines.get(orchId);
    if (engine) { engine.abort(); activeEngines.delete(orchId); }
    return { ok: true };
}

// Cleanup old sessions (called periodically)
function cleanup(maxAgeMs = 30 * 60 * 1000) {
    const now = Date.now();
    for (const [id, session] of sessions) {
        if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(session.state) &&
            now - session.updatedAt > maxAgeMs) {
            sessions.delete(id);
        }
    }
}

module.exports = {
    localClassify,
    isEnabled,
    getOrchestratorConfig,
    toggleEnabled,
    submit,
    getSession,
    listSessions,
    approve,
    reject,
    cancel,
    cleanup,
    OrchestratorSession,  // exported for testing
};
