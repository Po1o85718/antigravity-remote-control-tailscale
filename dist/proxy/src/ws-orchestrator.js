// === WebSocket Orchestrator Protocol ===
// Dedicated WebSocket endpoint for orchestrator at /ws/orchestrator.
// Separate from /ws (UI) and /ws/agent (agent sessions).
//
// Protocol:
//   Client → Server: orch_submit, orch_approve, orch_reject, orch_cancel, orch_status, orch_list
//   Server → Client: orch_submit_result, orch_state, orch_plan, orch_complete,
//                    orch_approve_result, orch_reject_result, orch_cancel_result,
//                    orch_status_result, orch_list_result, orch_error

const crypto = require('crypto');
const orchestrator = require('./orchestrator');

/**
 * Set up the orchestrator WebSocket server.
 * @param {import('ws').WebSocketServer} wss
 */
function setupOrchestratorWebSocket(wss) {
    wss.on('connection', (ws, req) => {
        // Auth check (same pattern as ws-agent.js)
        const authKey = process.env.AUTH_KEY || '';
        if (authKey) {
            const ip = req.socket.remoteAddress || '';
            const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
            if (!isLocal) {
                const url = new URL(req.url, 'http://localhost');
                const key = url.searchParams.get('auth_key') || url.searchParams.get('_t');
                if (key !== authKey) {
                    ws.close(4401, 'Unauthorized');
                    return;
                }
            }
        }

        // Assign a unique connection ID
        ws._connectionId = crypto.randomUUID();

        console.log('[WS-Orchestrator] New connection', ws._connectionId.substring(0, 8));

        ws.on('message', async (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            } catch {
                _send(ws, { type: 'orch_error', message: 'Invalid JSON' });
                return;
            }

            try {
                switch (msg.type) {
                    case 'orch_toggle': {
                        const enabled = orchestrator.toggleEnabled(!!msg.enabled);
                        _send(ws, { type: 'orch_toggle', enabled });
                        break;
                    }

                    case 'orch_submit': {
                        if (!msg.task) {
                            _send(ws, { type: 'orch_error', message: 'Missing "task" field' });
                            break;
                        }
                        const result = orchestrator.submit(msg.task, { type: 'ws-orchestrator', ws });
                        _send(ws, { type: 'orch_submit_result', ...result });
                        break;
                    }

                    case 'orch_approve': {
                        if (!msg.orchId) {
                            _send(ws, { type: 'orch_error', message: 'Missing "orchId" field' });
                            break;
                        }
                        const result = orchestrator.approve(msg.orchId);
                        _send(ws, { type: 'orch_approve_result', ...result });
                        break;
                    }

                    case 'orch_reject': {
                        if (!msg.orchId) {
                            _send(ws, { type: 'orch_error', message: 'Missing "orchId" field' });
                            break;
                        }
                        const result = orchestrator.reject(msg.orchId);
                        _send(ws, { type: 'orch_reject_result', ...result });
                        break;
                    }

                    case 'orch_cancel': {
                        if (!msg.orchId) {
                            _send(ws, { type: 'orch_error', message: 'Missing "orchId" field' });
                            break;
                        }
                        const result = orchestrator.cancel(msg.orchId);
                        _send(ws, { type: 'orch_cancel_result', ...result });
                        break;
                    }

                    case 'orch_status': {
                        if (!msg.orchId) {
                            _send(ws, { type: 'orch_error', message: 'Missing "orchId" field' });
                            break;
                        }
                        const session = orchestrator.getSession(msg.orchId);
                        if (!session) {
                            _send(ws, { type: 'orch_error', orchId: msg.orchId, message: 'Orchestration not found' });
                            break;
                        }
                        _send(ws, { type: 'orch_status_result', ...session.toJSON() });
                        break;
                    }

                    case 'orch_list': {
                        _send(ws, {
                            type: 'orch_list_result',
                            enabled: orchestrator.isEnabled(),
                            sessions: orchestrator.listSessions(),
                        });
                        break;
                    }

                    default:
                        _send(ws, { type: 'orch_error', message: `Unknown message type: ${msg.type}` });
                }
            } catch (e) {
                _send(ws, { type: 'orch_error', orchId: msg.orchId, message: e.message });
            }
        });

        ws.on('close', () => {
            console.log('[WS-Orchestrator] Connection closed', ws._connectionId.substring(0, 8));
        });

        ws.on('error', (err) => {
            console.error('[WS-Orchestrator] WebSocket error:', err.message);
        });
    });
}

// ── Internal ─────────────────────────────────────────────────────────────────

function _send(ws, data) {
    if (ws.readyState === 1) {
        ws.send(JSON.stringify(data));
    }
}

module.exports = { setupOrchestratorWebSocket };
