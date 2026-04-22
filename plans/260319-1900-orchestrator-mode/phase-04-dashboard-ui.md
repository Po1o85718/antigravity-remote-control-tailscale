# Phase 04: Dashboard UI (Toggle + Plan View + Progress)
Trạng thái: ⬜ Chờ
Phụ thuộc: Phase 01, Phase 03
Ước tính: 3 sessions
Ưu tiên: P1-High

## Mục Tiêu
Dashboard UI cho Orchestrator: toggle switch, plan approval view, real-time wave progress, subtask status. Tích hợp vào sidebar hiện tại.

## Yêu Cầu
### Chức Năng
- [ ] Toggle switch trong Settings hoặc sidebar header
- [ ] Plan approval view: hiển thị subtasks, file scope, approve/reject buttons
- [ ] Real-time progress: wave indicator, subtask status badges
- [ ] Subtask detail: expand to see AI output, files modified
- [ ] Cancel button: abort orchestration mid-execution
- [ ] Token usage estimation display (pre-approval)

### Phi Chức Năng
- [ ] Responsive: hoạt động trên mobile browser
- [ ] Dark mode compatible
- [ ] Animation mượt cho progress transitions
- [ ] Không block chat khi orchestrator đang chạy

## Các Bước Thực Hiện
| # | Task | Phụ thuộc | Ước tính | Trạng thái |
|---|------|-----------|----------|------------|
| 1 | Create `orchestrator-api.ts` — client API helpers | - | 30m | ⬜ |
| 2 | Add Orchestrator tab/badge in `app-sidebar.tsx` | - | 30m | ⬜ |
| 3 | Create toggle switch component (settings or header) | Task 1 | 30m | ⬜ |
| 4 | Create Plan Approval view (subtask cards + approve/reject) | Task 1 | 1.5h | ⬜ |
| 5 | Create Wave Progress view (real-time status) | Task 1 | 1.5h | ⬜ |
| 6 | Create subtask detail expandable panel | Task 5 | 45m | ⬜ |
| 7 | Wire WS events → React state updates | Task 4,5 | 45m | ⬜ |
| 8 | Add cancel/abort functionality | Task 7 | 20m | ⬜ |
| 9 | Polish: animations, loading states, error states | Task 4-8 | 1h | ⬜ |

## Files Cần Tạo/Sửa
- `packages/web/components/orchestrator-view.tsx` — [NEW] Main orchestrator UI
- `packages/web/lib/orchestrator-api.ts` — [NEW] Client API helpers
- `packages/web/components/app-sidebar.tsx` — [MODIFY] Add orchestrator tab
- `packages/web/app/page.tsx` — [MODIFY] Add orchestrator view route

## UI Design Sketch
```
┌─────────────────────────────────────────┐
│ ⚡ Orchestrator Mode  [ON ]             │
├─────────────────────────────────────────┤
│                                         │
│ 📋 Plan: "Build login + signup"         │
│ ─────────────────────────────────────── │
│                                         │
│ Wave 1 ████████████████████ 100% ✅      │
│  ├── 1. Create User model      ✅       │
│  └── 2. Create Auth API        ✅       │
│                                         │
│ Wave 2 ██████████░░░░░░░░░  60% 🔄      │
│  └── 3. Wire Login page        🔄       │
│                                         │
│ Wave 3 ░░░░░░░░░░░░░░░░░░░   0% ⏳      │
│  └── 4. Integration tests      ⏳       │
│                                         │
│        [Cancel Orchestration]           │
└─────────────────────────────────────────┘
```

## Tiêu Chí Test
- [ ] Toggle ON/OFF updates settings and shows badge
- [ ] Plan approval shows all subtasks with files and dependencies
- [ ] Approve triggers execution, reject cancels
- [ ] Progress updates in real-time via WS
- [ ] Subtask expand shows AI response text
- [ ] Cancel aborts all running cascades
- [ ] Mobile responsive

---
Phase Tiếp Theo: [Phase 05 — Channel Integration](phase-05-channels.md)
