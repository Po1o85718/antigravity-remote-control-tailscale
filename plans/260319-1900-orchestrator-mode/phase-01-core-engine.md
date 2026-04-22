# Phase 01: Core Engine + Smart Classify
Trạng thái: ⬜ Chờ
Phụ thuộc: Không
Ước tính: 2 sessions
Ưu tiên: P0-Critical

## Mục Tiêu
Tạo module orchestrator core với Smart Classify (phân loại tin nhắn server-side) và settings integration. Phase này tạo nền tảng — chưa có planner AI hay execution.

## Yêu Cầu
### Chức Năng
- [ ] `localClassify(message)` — phân loại message thành direct/complex/uncertain
- [ ] `OrchestratorSession` class — quản lý 1 orchestration session
- [ ] State machine: IDLE → PLANNING → AWAITING_APPROVAL → EXECUTING → COMPLETED
- [ ] Settings integration: `orchestrator.enabled` toggle trong config.js
- [ ] WS message routing: khi ON, messages đi qua classify trước

### Phi Chức Năng
- [ ] Khi OFF: ZERO performance impact — không thêm latency
- [ ] Classify phải < 2ms (pure string operations, no AI)
- [ ] Backward compatible — không break bất kỳ flow cũ nào

## Các Bước Thực Hiện
| # | Task | Phụ thuộc | Ước tính | Trạng thái |
|---|------|-----------|----------|------------|
| 1 | Add orchestrator settings to `config.js` DEFAULT_SETTINGS | - | 15m | ⬜ |
| 2 | Create `orchestrator.js` — OrchestratorSession class + state machine | - | 1h | ⬜ |
| 3 | Implement `localClassify(message)` function | - | 30m | ⬜ |
| 4 | Add settings API routes in `routes.js` | Task 1 | 30m | ⬜ |
| 5 | Add WS routing: `orch_submit`, `orch_toggle` handlers in `ws.js` | Task 1,2 | 30m | ⬜ |
| 6 | Integration test: toggle ON → classify → route correctly | Task 2,3,5 | 30m | ⬜ |

## Dependencies Map
```
Task 1 (Settings) ─┬─► Task 4 (Routes)
                   │
Task 2 (Session)  ─┼─► Task 5 (WS routing)
                   │
Task 3 (Classify) ─┘─► Task 6 (Integration test)
```

## Files Cần Tạo/Sửa
- `packages/proxy/src/orchestrator.js` — [NEW] Core module: session, state, classify
- `packages/proxy/src/config.js` — [MODIFY] Add orchestrator to DEFAULT_SETTINGS
- `packages/proxy/src/routes.js` — [MODIFY] Add orchestrator settings endpoints
- `packages/proxy/src/ws.js` — [MODIFY] Add orch message handlers

## Config Schema (thêm vào DEFAULT_SETTINGS)
```javascript
orchestrator: {
    enabled: false,           // smart toggle
    maxSubtasks: 8,           // max tasks per orchestration
    maxParallel: 3,           // concurrent cascades limit
    autoApprove: false,       // skip approval step?
    subtaskTimeout: 300000,   // 5 min per subtask
    maxAutoFix: 3,            // retry limit (GSD pattern)
    stuckStepLimit: 20,       // paralysis guard threshold
}
```

## Tiêu Chí Test
- [ ] `localClassify("hello")` → "direct"
- [ ] `localClassify("build login and signup and dashboard")` → "complex"
- [ ] `localClassify("fix the button")` → "direct"
- [ ] Settings toggle persists across restart
- [ ] WS `orch_toggle` message updates settings and broadcasts state
- [ ] When OFF: message goes directly to cascade (zero overhead)
- [ ] When ON + direct message: message goes to cascade (bypass orchestrator)

## Rủi Ro & Blockers
| Rủi ro | Xác suất | Ảnh hưởng | Giải pháp |
|--------|----------|-----------|-----------|
| Classify false positive (simple → complex) | Trung bình | Thấp | Conservative thresholds, uncertain → AI fallback |
| Settings conflict with gateway | Thấp | Trung bình | Separate namespace in settings.json |

---
Phase Tiếp Theo: [Phase 02 — Planner + YAML Parser](phase-02-planner-yaml.md)
