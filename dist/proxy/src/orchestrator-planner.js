// === Orchestrator Planner ===
// Decomposes complex tasks into subtasks via a dedicated cascade.
// Key features:
//   - Server-side file tree injection (0 token cost for AI exploration)
//   - Git context injection (status + recent commits)
//   - Compact YAML output format (no JSON retries)
//   - Graceful fallback for malformed output

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { startCascade, sendMessage } = require('./cascade');
const { waitAndExtractResponse } = require('./cascade-relay');
const { getSettings } = require('./config');
const { getInstanceForCascade } = require('./poller');

// --- File Tree Generator (server-side, 0 tokens) ---
// Produces a compact tree for the planner prompt

const SKIP_DIRS = new Set([
    'node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out',
    '.cache', '.turbo', '.vercel', '__pycache__', '.venv', 'venv',
    'coverage', '.nyc_output', '.parcel-cache', '.svelte-kit',
]);

const SKIP_EXT = new Set([
    '.vsix', '.lock', '.map', '.min.js', '.min.css',
    '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp',
    '.woff', '.woff2', '.ttf', '.eot',
    '.mp3', '.mp4', '.wav', '.avi',
    '.zip', '.tar', '.gz', '.rar',
]);

function generateFileTree(rootDir, maxDepth = 3, prefix = '') {
    if (!rootDir || !fs.existsSync(rootDir)) return '(empty)';

    const lines = [];
    try {
        const entries = fs.readdirSync(rootDir, { withFileTypes: true })
            .filter(e => !e.name.startsWith('.') || e.name === '.env.example')
            .filter(e => !SKIP_DIRS.has(e.name))
            .sort((a, b) => {
                // Directories first, then files
                if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
                return a.name.localeCompare(b.name);
            });

        for (const entry of entries) {
            const fullPath = path.join(rootDir, entry.name);

            if (entry.isDirectory()) {
                if (maxDepth <= 0) {
                    lines.push(`${prefix}${entry.name}/...`);
                } else {
                    lines.push(`${prefix}${entry.name}/`);
                    const sub = generateFileTree(fullPath, maxDepth - 1, prefix + '  ');
                    if (sub && sub !== '(empty)') lines.push(sub);
                }
            } else {
                const ext = path.extname(entry.name).toLowerCase();
                if (!SKIP_EXT.has(ext)) {
                    lines.push(`${prefix}${entry.name}`);
                }
            }
        }
    } catch { /* permission error etc */ }

    // Truncate if too large (keep prompt compact)
    const result = lines.join('\n');
    if (result.length > 2000) {
        return result.substring(0, 2000) + '\n... (truncated)';
    }
    return result || '(empty)';
}

// --- Git Context (server-side, 0 tokens) ---

function getGitContext(rootDir) {
    if (!rootDir || !fs.existsSync(path.join(rootDir, '.git'))) return '';

    const parts = [];
    try {
        const status = execSync('git status --short', { cwd: rootDir, timeout: 5000, encoding: 'utf-8' });
        if (status.trim()) {
            const lines = status.trim().split('\n').slice(0, 10); // max 10 files
            parts.push(`Modified files:\n${lines.join('\n')}`);
            if (status.trim().split('\n').length > 10) parts.push('... (more)');
        }
    } catch { /* not a git repo or git not installed */ }

    try {
        const log = execSync('git log --oneline -5', { cwd: rootDir, timeout: 5000, encoding: 'utf-8' });
        if (log.trim()) {
            parts.push(`Recent commits:\n${log.trim()}`);
        }
    } catch { /* ignore */ }

    const result = parts.join('\n');
    return result.length > 500 ? result.substring(0, 500) + '...' : result;
}

// --- Planner Prompt ---
// Target: ~300 tokens. Compact, direct, YAML output.

function buildPlannerPrompt(task, workspace) {
    const fileTree = generateFileTree(workspace);
    const gitCtx = getGitContext(workspace);

    return `You are a task planner. Decompose this task into subtasks for parallel execution.

PROJECT FILES:
${fileTree}
${gitCtx ? `\nGIT STATUS:\n${gitCtx}` : ''}

TASK: ${task}

RULES:
- Max 8 subtasks, each 1-5 files
- Group by feature (vertical slices), not by layer
- Specify dependsOn for tasks that must wait
- Include verify command and done criteria
- Use existing project patterns and file conventions

RESPOND ONLY in this format:
---PLAN_START---
subtasks:
  - id: 1
    name: "Short task name"
    files: [path/to/file1.ts, path/to/file2.ts]
    dependsOn: []
    action: "What to implement"
    verify: "How to verify (command or check)"
    done: "Acceptance criteria"
  - id: 2
    name: "Another task"
    files: [path/to/file3.ts]
    dependsOn: [1]
    action: "Implementation details"
    verify: "Verification method"
    done: "Done when..."
---PLAN_END---`;
}

// --- YAML Parser ---
// Extracts YAML between delimiters, parses subtask array.
// Forgiving: handles AI variations in formatting.

function parsePlanYAML(text) {
    if (!text) return null;

    // Extract between delimiters
    const startMarker = '---PLAN_START---';
    const endMarker = '---PLAN_END---';
    const startIdx = text.indexOf(startMarker);
    const endIdx = text.indexOf(endMarker);

    let yamlContent;
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        yamlContent = text.substring(startIdx + startMarker.length, endIdx).trim();
    } else {
        // Fallback: try to find subtasks: pattern directly
        const match = text.match(/subtasks:\s*\n([\s\S]+?)(?:\n---|\n\n\n|$)/);
        if (match) {
            yamlContent = 'subtasks:\n' + match[1];
        } else {
            return null;
        }
    }

    // Parse YAML manually (avoid heavy yaml dependency)
    // Format: indented list of key-value pairs
    try {
        return parseSubtasksYAML(yamlContent);
    } catch (e) {
        console.error('[Planner] YAML parse error:', e.message);
        return null;
    }
}

function parseSubtasksYAML(yaml) {
    const subtasks = [];
    // Split by "  - id:" pattern (each subtask block)
    const blocks = yaml.split(/(?=\s+-\s+id:)/);

    for (const block of blocks) {
        if (!block.trim() || !block.includes('id:')) continue;

        const task = {};

        // Extract fields using regex
        const idMatch = block.match(/id:\s*(\d+)/);
        const nameMatch = block.match(/name:\s*"([^"]+)"/);
        const filesMatch = block.match(/files:\s*\[([^\]]+)\]/);
        const depsMatch = block.match(/dependsOn:\s*\[([^\]]*)\]/);
        const actionMatch = block.match(/action:\s*"([^"]+)"/);
        const verifyMatch = block.match(/verify:\s*"([^"]+)"/);
        const doneMatch = block.match(/done:\s*"([^"]+)"/);

        if (!idMatch) continue;

        task.id = parseInt(idMatch[1]);
        task.name = nameMatch ? nameMatch[1] : `Task ${task.id}`;
        task.files = filesMatch
            ? filesMatch[1].split(',').map(f => f.trim().replace(/['"]/g, '')).filter(Boolean)
            : [];
        task.dependsOn = depsMatch && depsMatch[1].trim()
            ? depsMatch[1].split(',').map(d => parseInt(d.trim())).filter(n => !isNaN(n))
            : [];
        task.action = actionMatch ? actionMatch[1] : '';
        task.verify = verifyMatch ? verifyMatch[1] : '';
        task.done = doneMatch ? doneMatch[1] : '';
        task.state = 'pending';

        subtasks.push(task);
    }

    return subtasks.length > 0 ? subtasks : null;
}

// --- Plan Validation (4 checks from GSD) ---

function validatePlan(subtasks) {
    const errors = [];

    // 1. Task completeness — each task has name, files, action
    for (const t of subtasks) {
        if (!t.name) errors.push(`Task ${t.id}: missing name`);
        if (!t.files || t.files.length === 0) errors.push(`Task ${t.id}: no files specified`);
        if (!t.action) errors.push(`Task ${t.id}: no action specified`);
    }

    // 2. Dependency correctness — referenced IDs exist
    const ids = new Set(subtasks.map(t => t.id));
    for (const t of subtasks) {
        for (const dep of (t.dependsOn || [])) {
            if (!ids.has(dep)) errors.push(`Task ${t.id}: depends on non-existent task ${dep}`);
        }
    }

    // 3. Circular dependency detection
    try {
        computeWavesForValidation(subtasks);
    } catch {
        errors.push('Circular dependency detected');
    }

    // 4. File ownership — no file appears in >1 same-wave task
    // (This is checked at execution time by FileLock, but warn here)

    return errors;
}

// Simple wave computation for validation only
function computeWavesForValidation(subtasks) {
    const completed = new Set();
    let remaining = subtasks.length;
    let iterations = 0;
    while (remaining > 0) {
        const wave = subtasks
            .filter(t => !completed.has(t.id))
            .filter(t => (t.dependsOn || []).every(d => completed.has(d)));
        if (!wave.length) throw new Error('Circular dependency');
        wave.forEach(t => completed.add(t.id));
        remaining -= wave.length;
        if (++iterations > 100) throw new Error('Too many waves');
    }
}

// --- Main Planner Entry Point ---

async function runPlanner(task, workspace) {
    const prompt = buildPlannerPrompt(task, workspace);
    console.log(`[Planner] Prompt size: ${prompt.length} chars (~${Math.ceil(prompt.length / 4)} tokens)`);

    // Start a dedicated planner cascade
    let cascadeId;
    try {
        cascadeId = await startCascade();
        console.log(`[Planner] Started planner cascade: ${cascadeId}`);
    } catch (e) {
        console.error('[Planner] Failed to start cascade:', e.message);
        return { error: 'Failed to start planner cascade', details: e.message };
    }

    // Send planner prompt
    const settings = getSettings();
    try {
        await sendMessage(cascadeId, prompt, {
            modelId: settings.defaultModel || 'MODEL_PLACEHOLDER_M26',
            mode: 'conversational',      // fast mode for planning
            timeoutMs: 120000,            // 2 min timeout
        });
    } catch (e) {
        console.error('[Planner] Failed to send message:', e.message);
        return { error: 'Failed to send planner prompt', details: e.message };
    }

    // Wait for response
    const inst = getInstanceForCascade(cascadeId) || null;
    const response = await waitAndExtractResponse(cascadeId, {
        inst,
        fromStepIndex: -1,
        timeoutMs: 120000,
        log: (type, msg) => console.log(`[Planner] ${msg}`),
    });

    if (!response || !response.text) {
        console.error('[Planner] No response from planner cascade');
        return { error: 'No response from planner' };
    }

    console.log(`[Planner] Response: ${response.text.substring(0, 200)}...`);

    // Parse YAML plan
    const subtasks = parsePlanYAML(response.text);
    if (!subtasks) {
        console.warn('[Planner] Could not parse YAML — falling back to single task');
        return {
            subtasks: [{
                id: 1,
                name: 'Execute task',
                files: [],
                dependsOn: [],
                action: task,
                verify: '',
                done: 'Task completed',
                state: 'pending',
            }],
            raw: response.text,
            fallback: true,
            cascadeId,
        };
    }

    // Validate plan
    const errors = validatePlan(subtasks);
    if (errors.length > 0) {
        console.warn(`[Planner] Plan validation warnings: ${errors.join(', ')}`);
    }

    return {
        subtasks,
        raw: response.text,
        validationErrors: errors,
        cascadeId,
    };
}

module.exports = {
    generateFileTree,
    getGitContext,
    buildPlannerPrompt,
    parsePlanYAML,
    validatePlan,
    runPlanner,
};
