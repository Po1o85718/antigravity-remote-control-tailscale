# Phase 03: Wave Engine + FileLock
Trạng thái: ⬜ Chờ
Phụ thuộc: Phase 02
Ước tính: 2 sessions
Ưu tiên: P0-Critical

## Mục Tiêu
Implement wave-based parallel execution engine. Subtasks grouped into waves based on dependency DAG. FileLock prevents file conflicts. Sub-cascades spawned fresh per subtask (GSD: 100% fresh context).

## Yêu Cầu
### Chức Năng
- [ ] `computeWaves(subtasks)` — dependency DAG → ordered wave array
- [ ] `FileLockRegistry` — server-side file locking per subtask
- [ ] `WaveEngine.executeWave(wave)` — parallel cascade execution with semaphore
- [ ] `buildSubtaskPrompt(subtask, context)` — compact prompt for sub-agent
- [ ] Progress events: wave start, subtask start/complete/fail, wave complete
- [ ] Phase summary: batch summarize wave results (not per-subtask)

### Phi Chức Năng
- [ ] Max parallel cascades: 3 (semaphore enforced)
- [ ] Subtask timeout: 5 min (configurable)
- [ ] Circular dependency detection (throw error pre-execution)

## Các Bước Thực Hiện
| # | Task | Phụ thuộc | Ước tính | Trạng thái |
|---|------|-----------|----------|------------|
| 1 | Implement `computeWaves(subtasks)` — DAG algorithm | - | 30m | ⬜ |
| 2 | Implement `FileLockRegistry` class | - | 30m | ⬜ |
| 3 | Create `orchestrator-wave.js` — WaveEngine class | Task 1,2 | 1.5h | ⬜ |
| 4 | Implement `buildSubtaskPrompt()` — compact sub-agent prompt | - | 30m | ⬜ |
| 5 | Implement batch phase summary (server-side, compact) | - | 20m | ⬜ |
| 6 | Wire WaveEngine into OrchestratorSession → EXECUTING state | Task 3,4,5 | 45m | ⬜ |
| 7 | Add WS progress events broadcasting | Task 6 | 30m | ⬜ |
| 8 | Test: 3 subtasks (2 parallel + 1 dependent) → correct order | Task 6 | 30m | ⬜ |

## Dependencies Map
```
Task 1 (Waves) ──┐
Task 2 (Lock)   ─┼─► Task 3 (WaveEngine) ─┐
                                           ├─► Task 6 (Wire) ─► Task 7 (Events)
Task 4 (Prompt) ──────────────────────────┤                        │
Task 5 (Summary) ─────────────────────────┘                        ▼
                                                           Task 8 (Test)
```

## Files Cần Tạo/Sửa
- `packages/proxy/src/orchestrator-wave.js` — [NEW] Wave engine, file lock, execution
- `packages/proxy/src/orchestrator.js` — [MODIFY] Wire wave engine into session
- `packages/proxy/src/ws.js` — [MODIFY] Broadcast orch progress events

## Wave Algorithm
```javascript
function computeWaves(subtasks) {
    const completed = new Set();
    const waves = [];
    let remaining = subtasks.length;
    while (remaining > 0) {
        const wave = subtasks
            .filter(t => !completed.has(t.id))
            .filter(t => (t.dependsOn || []).every(d => completed.has(d)));
        if (!wave.length) throw new Error('Circular dependency detected');
        waves.push(wave);
        wave.forEach(t => completed.add(t.id));
        remaining -= wave.length;
    }
    return waves;
}
```

## FileLock API
```javascript
class FileLockRegistry {
    lock(taskId, files)       → true | { conflict, lockedBy }
    unlock(taskId)            → void
    isLocked(file)            → taskId | null
    getConflicts(files)       → [{ file, lockedBy }]
    clear()                   → void (cleanup)
}
```

## Tiêu Chí Test
- [ ] `computeWaves([A(deps:[]),B(deps:[]),C(deps:[A,B])])` → [[A,B],[C]]
- [ ] `computeWaves` throws on circular dependency
- [ ] FileLock: lock A → lock A again → conflict
- [ ] FileLock: lock A files → lock B non-overlapping → OK (parallel)
- [ ] WaveEngine: 2 parallel subtasks start simultaneously
- [ ] WaveEngine: dependent subtask waits for wave completion
- [ ] Subtask timeout triggers after 5 min
- [ ] Progress events broadcast via WS

## Rủi Ro & Blockers
| Rủi ro | Xác suất | Ảnh hưởng | Giải pháp |
|--------|----------|-----------|-----------|
| LS API overload (3 concurrent) | Trung bình | Cao | Semaphore + backoff |
| Sub-agent modifies unlocked files | Thấp | Cao | Prompt scoping + post-wave git diff |
| Cascade creation limit | Thấp | Cao | Queue excess tasks |

---
Phase Tiếp Theo: [Phase 04 — Dashboard UI](phase-04-dashboard-ui.md)
