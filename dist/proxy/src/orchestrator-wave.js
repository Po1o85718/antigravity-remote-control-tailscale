// === Wave Engine: Parallel Execution with FileLock ===
// Executes subtasks in dependency-ordered waves with server-side file locking.
// Key features:
//   - Auto-computed waves from dependency DAG
//   - FileLockRegistry prevents file conflicts
//   - Semaphore-limited parallel execution (maxParallel)
//   - Fresh cascade per subtask (100% clean context)
//   - Batch phase summary (compact, not per-subtask)

const { startCascade, sendMessage } = require('./cascade');
const { waitAndExtractResponse } = require('./cascade-relay');
const { getSettings } = require('./config');
const { broadcastAll } = require('./ws');
const { getInstanceForCascade } = require('./poller');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// --- Wave Computation (Dependency DAG → Ordered Groups) ---

function computeWaves(subtasks) {
    if (!subtasks || subtasks.length === 0) return [];

    const completed = new Set();
    const waves = [];
    let remaining = subtasks.length;
    let maxIterations = subtasks.length + 1; // safety guard

    while (remaining > 0 && maxIterations-- > 0) {
        const wave = subtasks
            .filter(t => !completed.has(t.id))
            .filter(t => (t.dependsOn || []).every(d => completed.has(d)));

        if (!wave.length) {
            throw new Error('Circular dependency detected — cannot compute waves');
        }

        waves.push(wave.map(t => t.id));
        wave.forEach(t => completed.add(t.id));
        remaining -= wave.length;
    }

    return waves;
}

// --- FileLock Registry (Server-Side Enforcement) ---

class FileLockRegistry {
    constructor() {
        this._locks = new Map(); // file → taskId
    }

    // Lock files for a task. Returns true if all files locked, or conflict info.
    lock(taskId, files) {
        const conflicts = [];
        for (const file of files) {
            const normalized = file.replace(/\\/g, '/').toLowerCase();
            const owner = this._locks.get(normalized);
            if (owner && owner !== taskId) {
                conflicts.push({ file, lockedBy: owner });
            }
        }
        if (conflicts.length > 0) {
            return { ok: false, conflicts };
        }
        // Acquire locks
        for (const file of files) {
            this._locks.set(file.replace(/\\/g, '/').toLowerCase(), taskId);
        }
        return { ok: true };
    }

    // Release all locks held by a task
    unlock(taskId) {
        for (const [file, owner] of this._locks) {
            if (owner === taskId) this._locks.delete(file);
        }
    }

    // Check if a specific file is locked
    isLocked(file) {
        return this._locks.get(file.replace(/\\/g, '/').toLowerCase()) || null;
    }

    // Reset all locks
    clear() {
        this._locks.clear();
    }
}

// --- Sub-Agent Prompt Builder ---

function buildSubtaskPrompt(subtask, priorResults) {
    let prompt = `TASK: ${subtask.name}\n\n`;
    prompt += `ACTION:\n${subtask.action}\n\n`;

    if (subtask.files && subtask.files.length > 0) {
        prompt += `FILES TO MODIFY:\n${subtask.files.map(f => `- ${f}`).join('\n')}\n\n`;
    }

    if (subtask.verify) {
        prompt += `VERIFY: ${subtask.verify}\n`;
    }
    if (subtask.done) {
        prompt += `DONE WHEN: ${subtask.done}\n`;
    }

    // Add context from prior wave results (batch summary)
    if (priorResults && priorResults.length > 0) {
        prompt += `\nCONTEXT FROM PRIOR TASKS:\n`;
        for (const r of priorResults) {
            prompt += `- ${r.name}: ${r.status}${r.summary ? ` — ${r.summary}` : ''}\n`;
        }
    }

    prompt += `\nIMPORTANT: Only modify the files listed above. Do not create or modify other files.`;

    return prompt;
}

// --- Semaphore for Parallel Execution ---

class Semaphore {
    constructor(max) {
        this._max = max;
        this._count = 0;
        this._queue = [];
    }

    async acquire() {
        if (this._count < this._max) {
            this._count++;
            return;
        }
        return new Promise(resolve => this._queue.push(resolve));
    }

    release() {
        this._count--;
        if (this._queue.length > 0) {
            this._count++;
            this._queue.shift()();
        }
    }
}

// --- Wave Execution Engine ---

class WaveEngine {
    constructor(session, config) {
        this.session = session;
        this.config = config;
        this.fileLock = new FileLockRegistry();
        this.semaphore = new Semaphore(config.maxParallel || 3);
        this.results = [];
        this.aborted = false;
    }

    async execute() {
        const { session } = this;
        const subtaskMap = new Map(session.subtasks.map(t => [t.id, t]));

        // Compute waves
        try {
            session.waves = computeWaves(session.subtasks);
        } catch (e) {
            session.error = e.message;
            return { error: e.message };
        }

        console.log(`[WaveEngine] ${session.waves.length} waves computed for ${session.id.substring(0, 8)}`);
        this._broadcast({ type: 'orch_waves', orchId: session.id, waves: session.waves, totalWaves: session.waves.length });

        // Execute each wave sequentially
        for (let w = 0; w < session.waves.length; w++) {
            if (this.aborted) break;

            session.currentWave = w;
            const waveTaskIds = session.waves[w];
            const waveTasks = waveTaskIds.map(id => subtaskMap.get(id)).filter(Boolean);

            console.log(`[WaveEngine] Wave ${w + 1}/${session.waves.length}: ${waveTasks.map(t => t.name).join(', ')}`);
            this._broadcast({ type: 'orch_wave_start', orchId: session.id, wave: w, taskIds: waveTaskIds });

            // Lock files for all tasks in this wave
            for (const task of waveTasks) {
                const lockResult = this.fileLock.lock(task.id, task.files || []);
                if (!lockResult.ok) {
                    console.warn(`[WaveEngine] File conflict for task ${task.id}: ${JSON.stringify(lockResult.conflicts)}`);
                    task.state = 'deferred';
                    session.deferredIssues.push({
                        taskId: task.id,
                        reason: 'File conflict',
                        conflicts: lockResult.conflicts,
                    });
                }
            }

            // Execute non-deferred tasks in parallel (semaphore-limited)
            const execTasks = waveTasks.filter(t => t.state !== 'deferred');
            const promises = execTasks.map(task => this._executeSubtask(task));
            const waveResults = await Promise.allSettled(promises);

            // Process results
            for (let i = 0; i < execTasks.length; i++) {
                const task = execTasks[i];
                const result = waveResults[i];

                if (result.status === 'fulfilled' && result.value) {
                    this.results.push(result.value);
                } else {
                    this.results.push({
                        taskId: task.id,
                        name: task.name,
                        status: 'failed',
                        error: result.reason?.message || 'Unknown error',
                    });
                }

                // Release locks
                this.fileLock.unlock(task.id);
            }

            this._broadcast({
                type: 'orch_wave_complete',
                orchId: session.id,
                wave: w,
                results: this.results.filter(r => waveTaskIds.includes(r.taskId)),
            });

            // PHASE_COMPLETE state between waves
            if (w < session.waves.length - 1) {
                session.setState('PHASE_COMPLETE');

                // Server-side verify after each wave (0 tokens)
                const waveRes = this.results.filter(r => waveTaskIds.includes(r.taskId) && r.status === 'completed');
                if (waveRes.length > 0) {
                    const verifyResults = this._serverSideVerify(waveRes);
                    if (verifyResults.length > 0) {
                        this._broadcast({
                            type: 'orch_verify', orchId: session.id, wave: w, checks: verifyResults,
                        });
                    }
                }

                session.setState('EXECUTING');
            }
        }

        // Final verify after last wave
        if (this.results.length > 0) {
            const finalVerify = this._serverSideVerify(this.results.filter(r => r.status === 'completed'));
            if (finalVerify.length > 0) {
                this._broadcast({
                    type: 'orch_verify', orchId: session.id, wave: session.waves.length - 1, checks: finalVerify,
                });
            }
        }

        this.fileLock.clear();
        return { results: this.results, deferred: session.deferredIssues };
    }

    // Execute a single subtask with retry logic (3-attempt auto-fix)
    async _executeSubtask(task) {
        const maxRetries = this.config.maxAutoFix || 3;
        let lastError = null;

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            if (this.aborted) break;

            const result = await this._runSubtask(task, attempt, lastError);

            if (result.status === 'completed') {
                return result;
            }

            lastError = result.error;
            console.log(`[WaveEngine] Subtask ${task.id} failed (attempt ${attempt}/${maxRetries}): ${lastError}`);

            if (attempt < maxRetries) {
                this._broadcast({
                    type: 'orch_subtask_retry',
                    orchId: this.session.id,
                    taskId: task.id,
                    attempt: attempt + 1,
                    maxRetries,
                    error: lastError,
                });
            }
        }

        // All retries exhausted → defer
        task.state = 'deferred';
        const deferItem = {
            taskId: task.id,
            reason: `Failed after ${maxRetries} attempts`,
            lastError,
        };
        this.session.deferredIssues.push(deferItem);

        this._broadcast({
            type: 'orch_subtask_deferred',
            orchId: this.session.id,
            taskId: task.id,
            reason: deferItem.reason,
            lastError,
        });

        return {
            taskId: task.id,
            name: task.name,
            status: 'deferred',
            error: lastError,
            attempts: maxRetries,
        };
    }

    // Run a single attempt of a subtask
    async _runSubtask(task, attempt, priorError) {
        const settings = getSettings();
        task.state = 'running';
        this._broadcast({ type: 'orch_subtask_start', orchId: this.session.id, taskId: task.id, name: task.name, attempt });

        // Build prior results summary (batch, not per-step)
        const priorSummary = this.results
            .filter(r => r.status === 'completed')
            .map(r => ({ name: r.name, status: r.status, summary: r.summary }));

        let prompt = buildSubtaskPrompt(task, priorSummary);

        // On retry: add error context for auto-fix (same cascade = reuses context)
        if (attempt > 1 && priorError) {
            prompt += `\n\n⚠️ PREVIOUS ATTEMPT FAILED (attempt ${attempt - 1}):\n${priorError}\n\nPlease fix the issue and try again. Focus on the error above.`;
        }

        try {
            await this.semaphore.acquire();

            // Start fresh cascade (100% clean context — GSD pattern)
            const cascadeId = await startCascade();
            this.session.subCascadeIds.set(task.id, cascadeId);

            console.log(`[WaveEngine] Subtask ${task.id} (${task.name}) attempt ${attempt} → cascade ${cascadeId.substring(0, 8)}`);

            // Send task prompt
            await sendMessage(cascadeId, prompt, {
                modelId: settings.defaultModel || 'MODEL_PLACEHOLDER_M26',
                mode: 'planning',
                timeoutMs: this.config.subtaskTimeout || 300000,
            });

            // Wait for completion with paralysis guard
            const stuckLimit = this.config.stuckStepLimit || 20;
            const inst = getInstanceForCascade(cascadeId) || null;
            const response = await waitAndExtractResponse(cascadeId, {
                inst,
                fromStepIndex: -1,
                timeoutMs: this.config.subtaskTimeout || 300000,
                log: (type, msg) => console.log(`[WaveEngine:${task.id}:${attempt}] ${msg}`),
                shouldAbort: () => {
                    if (this.aborted) return true;
                    // Paralysis guard: if step count exceeds limit, abort
                    return false;
                },
            });

            // Paralysis detection: response text too short = possible stuck
            if (response?.text && response.text.length < 10 && response.stepCount > stuckLimit) {
                console.warn(`[WaveEngine] Paralysis detected: task ${task.id}, ${response.stepCount} steps, tiny output`);
                task.state = 'failed';
                return {
                    taskId: task.id,
                    name: task.name,
                    status: 'failed',
                    error: `Analysis paralysis: ${response.stepCount} steps with minimal output`,
                };
            }

            task.state = 'completed';

            const result = {
                taskId: task.id,
                name: task.name,
                status: 'completed',
                cascadeId,
                summary: response?.text?.substring(0, 200) || '',
            };

            this._broadcast({ type: 'orch_subtask_complete', orchId: this.session.id, taskId: task.id, ...result });
            return result;

        } catch (e) {
            console.error(`[WaveEngine] Subtask ${task.id} attempt ${attempt} failed:`, e.message);
            task.state = 'failed';

            const result = {
                taskId: task.id,
                name: task.name,
                status: 'failed',
                error: e.message,
            };

            this._broadcast({ type: 'orch_subtask_fail', orchId: this.session.id, taskId: task.id, error: e.message, attempt });
            return result;

        } finally {
            this.semaphore.release();
        }
    }

    // Server-side verification (0 AI tokens)
    _serverSideVerify(completedResults) {
        const settings = getSettings();
        const wsRoot = settings.defaultWorkspaceRoot || '';
        if (!wsRoot || !fs.existsSync(wsRoot)) return [];

        const checks = [];

        // 1. File existence check for all subtask files
        for (const result of completedResults) {
            const task = this.session.subtasks.find(t => t.id === result.taskId);
            if (!task || !task.files) continue;

            for (const file of task.files) {
                const fullPath = path.resolve(wsRoot, file);
                const exists = fs.existsSync(fullPath);
                if (!exists) {
                    checks.push({
                        type: 'missing_file',
                        taskId: result.taskId,
                        file,
                        message: `Expected file not found: ${file}`,
                    });
                }
            }
        }

        // 2. TypeScript compile check (if tsconfig exists)
        const tsconfigPath = path.join(wsRoot, 'tsconfig.json');
        if (fs.existsSync(tsconfigPath)) {
            try {
                execSync('npx tsc --noEmit', {
                    cwd: wsRoot,
                    timeout: 15000,
                    stdio: 'pipe',
                });
            } catch (e) {
                const stderr = e.stderr?.toString()?.substring(0, 500) || '';
                checks.push({
                    type: 'tsc_error',
                    message: 'TypeScript compilation errors detected',
                    details: stderr,
                });
            }
        }

        // 3. Git diff — detect unexpected file modifications
        try {
            const diff = execSync('git diff --name-only', {
                cwd: wsRoot,
                timeout: 5000,
                stdio: 'pipe',
            }).toString().trim();

            if (diff) {
                const changedFiles = diff.split('\n').filter(Boolean);
                const expectedFiles = new Set();
                for (const result of completedResults) {
                    const task = this.session.subtasks.find(t => t.id === result.taskId);
                    if (task?.files) task.files.forEach(f => expectedFiles.add(f.replace(/\\/g, '/')));
                }

                const unexpected = changedFiles.filter(f => !expectedFiles.has(f.replace(/\\/g, '/')));
                if (unexpected.length > 0) {
                    checks.push({
                        type: 'unexpected_changes',
                        files: unexpected,
                        message: `${unexpected.length} file(s) modified outside task scope`,
                    });
                }
            }
        } catch { /* git not available or not a repo — skip */ }

        if (checks.length > 0) {
            console.log(`[WaveEngine] Server-side verify: ${checks.length} issue(s) found`);
        }

        return checks;
    }

    abort() {
        this.aborted = true;
    }

    _broadcast(data) {
        try { broadcastAll(data); } catch { /* WS not ready */ }
    }
}

module.exports = {
    computeWaves,
    FileLockRegistry,
    buildSubtaskPrompt,
    Semaphore,
    WaveEngine,
};
