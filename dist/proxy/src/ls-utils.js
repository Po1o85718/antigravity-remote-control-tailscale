// === LS Instance Utilities ===
// Shared helper for resolving Language Server instances by workspace name.
// Used by agent-session-manager, ws-agent, and ws-orchestrator.

/**
 * Resolve a Language Server instance by workspace name.
 * @param {string} workspace - Workspace name to look up
 * @returns {{ port: number, csrfToken: string, useTls: boolean } | null}
 */
function resolveLsInst(workspace) {
    if (!workspace) return null;
    try {
        const { lsInstances } = require('./config');
        const match = lsInstances.find(
            i => i.workspaceName && i.workspaceName.toLowerCase() === workspace.toLowerCase()
        );
        if (match) {
            return { port: match.port, csrfToken: match.csrfToken, useTls: match.useTls };
        }
    } catch { /* config not ready */ }
    return null;
}

/**
 * Get the first available LS instance (fallback when workspace is unknown).
 * @returns {{ port: number, csrfToken: string, useTls: boolean } | null}
 */
function getDefaultLsInst() {
    try {
        const { lsInstances } = require('./config');
        if (lsInstances.length > 0) {
            const inst = lsInstances[0];
            return { port: inst.port, csrfToken: inst.csrfToken, useTls: inst.useTls };
        }
    } catch { /* config not ready */ }
    return null;
}

module.exports = { resolveLsInst, getDefaultLsInst };
