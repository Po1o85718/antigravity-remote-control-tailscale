# Phase 06: Quality — Auto-fix + Guards + Server-side Verify
Trạng thái: ⬜ Chờ
Phụ thuộc: Phase 03
Ước tính: 2 sessions
Ưu tiên: P2-Medium

## Mục Tiêu
Implement GSD-inspired quality patterns: 3-attempt auto-fix with deferral, analysis paralysis guard, and server-side post-wave verification. These make the orchestrator resilient and token-efficient.

## Yêu Cầu
### Chức Năng
- [ ] **3-attempt auto-fix:** subtask fail → retry up to 3× → defer → continue
- [ ] **Paralysis guard:** detect stuck sub-agent (20+ steps, no file changes) → timeout
- [ ] **Server-side verify:** post-wave `tsc`, `npm test`, or file existence check (0 tokens)
- [ ] **Deferred issues report:** collect deferred failures → show summary to user
- [ ] **Post-wave git diff:** detect unexpected file modifications outside scope

### Phi Chức Năng
- [ ] Auto-fix retries use SAME cascade (context reuse for fix)
- [ ] Guard triggers within 30 seconds of detection
- [ ] Verification < 10 seconds (server-side only, no AI)

## Các Bước Thực Hiện
| # | Task | Phụ thuộc | Ước tính | Trạng thái |
|---|------|-----------|----------|------------|
| 1 | Implement retry logic in WaveEngine (3-attempt + defer) | - | 45m | ⬜ |
| 2 | Implement paralysis guard (step counter monitor) | - | 30m | ⬜ |
| 3 | Implement server-side verify (file exists + tsc + test) | - | 45m | ⬜ |
| 4 | Implement post-wave git diff check | - | 30m | ⬜ |
| 5 | Create deferred issues aggregator + report UI | Task 1 | 30m | ⬜ |
| 6 | Integration test: fail task → auto-fix × 3 → defer → continue | Task 1-4 | 30m | ⬜ |

## Files Cần Tạo/Sửa
- `packages/proxy/src/orchestrator-wave.js` — [MODIFY] Add retry, guard, verify logic
- `packages/proxy/src/orchestrator.js` — [MODIFY] Deferred issues report
- `packages/web/components/orchestrator-view.tsx` — [MODIFY] Deferred issues UI

## Auto-Fix Rules (from GSD)
| Rule | Trigger | Action | User? |
|------|---------|--------|:---:|
| 1 | Bug in subtask output | Auto-fix (same cascade) | ❌ |
| 2 | Missing critical file | Auto-create | ❌ |
| 3 | Import/dependency broken | Auto-fix | ❌ |
| 4 | Architectural change needed | **STOP + ask user** | ✅ |

## Paralysis Guard Logic
```javascript
// In WaveEngine, monitor sub-cascade steps:
if (readStepsWithoutWrite >= config.stuckStepLimit) {
    // Sub-agent stuck in analysis loop
    abortCascade(cascadeId);
    subtask.state = 'DEFERRED';
    subtask.reason = 'Analysis paralysis: 20+ reads without writes';
}
```

## Server-side Verify
```javascript
async function serverSideVerify(subtask, workspace) {
    const checks = [];
    // 1. Files exist
    for (const f of subtask.files) {
        checks.push({ file: f, exists: fs.existsSync(path.join(workspace, f)) });
    }
    // 2. TypeScript compile (if applicable)
    if (fs.existsSync(path.join(workspace, 'tsconfig.json'))) {
        const { status } = spawnSync('npx', ['tsc', '--noEmit'], { cwd: workspace, timeout: 10000 });
        checks.push({ tsc: status === 0 });
    }
    // 3. Git diff (unexpected changes)
    const diff = execSync('git diff --name-only', { cwd: workspace }).toString();
    const unexpected = diff.split('\n').filter(f => !subtask.files.includes(f));
    checks.push({ unexpectedChanges: unexpected });
    return checks;
}
```

## Tiêu Chí Test
- [ ] Subtask fails → retried → succeeds on 2nd attempt
- [ ] Subtask fails 3× → deferred → next subtask continues
- [ ] Stuck sub-agent (20 reads, 0 writes) → timeout + deferred
- [ ] Server verify: created files exist
- [ ] Server verify: `tsc --noEmit` passes
- [ ] Post-wave: unexpected files flagged in report
- [ ] Deferred issues shown to user at end

---
🎉 Phase 06 là phase cuối. Sau khi hoàn thành → Orchestrator Mode production-ready.
