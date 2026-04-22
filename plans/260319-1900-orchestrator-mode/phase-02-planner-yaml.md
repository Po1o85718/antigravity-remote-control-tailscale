# Phase 02: Planner + YAML Parser
Trạng thái: ⬜ Chờ
Phụ thuộc: Phase 01
Ước tính: 2 sessions
Ưu tiên: P0-Critical

## Mục Tiêu
Tạo planner cascade — gửi prompt tới AI để decompose task phức tạp thành subtasks. Nhận kết quả YAML (không JSON — tránh retry). Inject IDE context (file tree, git status) server-side.

## Yêu Cầu
### Chức Năng
- [ ] `PlannerPrompt` — compact prompt template (~300 tokens) với file tree injection
- [ ] `generateFileTree(workspace)` — server-side recursive file tree (skip node_modules, .git)
- [ ] `getGitContext(workspace)` — git status + recent commits (0 token cost)
- [ ] `parsePlanYAML(text)` — extract YAML between `---PLAN_START---` / `---PLAN_END---`
- [ ] `startPlanner(task, context)` — start cascade, inject prompt, wait for plan
- [ ] Graceful fallback: invalid YAML → treat as direct task (1 subtask)

### Phi Chức Năng
- [ ] Planner prompt < 400 tokens (target: ~300)
- [ ] File tree generation < 100ms
- [ ] YAML parser handles malformed AI output without crash

## Các Bước Thực Hiện
| # | Task | Phụ thuộc | Ước tính | Trạng thái |
|---|------|-----------|----------|------------|
| 1 | Implement `generateFileTree(workspace, maxDepth)` | - | 30m | ⬜ |
| 2 | Implement `getGitContext(workspace)` | - | 20m | ⬜ |
| 3 | Write `PLANNER_PROMPT` template with YAML output format | - | 30m | ⬜ |
| 4 | Create `orchestrator-planner.js` module | Task 1,2,3 | 1h | ⬜ |
| 5 | Implement `parsePlanYAML(text)` with delimiter extraction | - | 30m | ⬜ |
| 6 | Integrate planner into OrchestratorSession flow | Task 4,5 | 45m | ⬜ |
| 7 | Test with real AI: send complex task → get valid YAML plan | Task 6 | 30m | ⬜ |

## Dependencies Map
```
Task 1 (FileTree) ──┐
Task 2 (Git)       ─┼─► Task 4 (Planner Module) ─┐
Task 3 (Prompt)    ─┘                             ├─► Task 6 (Integration)
Task 5 (Parser)  ──────────────────────────────────┘       │
                                                           ▼
                                                     Task 7 (Real test)
```

## Files Cần Tạo/Sửa
- `packages/proxy/src/orchestrator-planner.js` — [NEW] Planner prompt, file tree, git context, YAML parser
- `packages/proxy/src/orchestrator.js` — [MODIFY] Wire planner into session state machine

## Planner Prompt Design
```
You will decompose a complex task into subtasks.

PROJECT CONTEXT (server-injected, AI doesn't explore):
[compact file tree here]
[git status here]

RESPOND in this EXACT format:
---PLAN_START---
subtasks:
  - id: 1
    name: "Task name"
    files: [file1.ts, file2.ts]
    dependsOn: []
    action: "Specific implementation steps"
    verify: "Command to verify completion"
    done: "Acceptance criteria"
---PLAN_END---
```

## Tiêu Chí Test
- [ ] `generateFileTree()` returns compact tree < 2KB for typical project
- [ ] `getGitContext()` returns status + last 5 commits in < 500 chars
- [ ] `parsePlanYAML()` handles valid YAML → returns subtask array
- [ ] `parsePlanYAML()` handles broken YAML → returns null (fallback to direct)
- [ ] Full flow: task → planner cascade → YAML plan → parsed subtasks

## Rủi Ro & Blockers
| Rủi ro | Xác suất | Ảnh hưởng | Giải pháp |
|--------|----------|-----------|-----------|
| AI ignores YAML format | Trung bình | Trung bình | Delimiter extraction + regex fallback |
| File tree too large | Thấp | Thấp | maxDepth=3, skip large dirs |
| Planner cascade takes too long | Thấp | Trung bình | stepLimit: 500, timeout: 2min |

---
Phase Tiếp Theo: [Phase 03 — Wave Engine + FileLock](phase-03-wave-engine.md)
