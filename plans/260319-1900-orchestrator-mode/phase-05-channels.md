# Phase 05: Channel Integration (Discord / Telegram / API Gateway)
Trạng thái: ⬜ Chờ
Phụ thuộc: Phase 01, Phase 03

> ⚠️ Toggle ON/OFF là **global setting** — toggle 1 lần trong Dashboard Settings → apply cho TẤT CẢ channels. Channels chỉ query status, không toggle riêng.
Ước tính: 2 sessions
Ưu tiên: P2-Medium

## Mục Tiêu
Mở rộng Orchestrator mode ra tất cả channels. User có thể toggle, submit tasks, approve/reject, và theo dõi progress từ Discord, Telegram, và API Gateway.

## Yêu Cầu
### Chức Năng
- [ ] Discord: `/rc orchestrator status` — check if mode is ON/OFF
- [ ] Discord: `/rc orchestrate <task>` → plan → emoji approve (✅/❌)
- [ ] Discord: Progress embeds với wave status
- [ ] Telegram: `/orchestrator status` — check mode status
- [ ] Telegram: Forward complex tasks → plan → inline keyboard approve
- [ ] API Gateway: auto-detect via global setting (no extra header needed)
- [ ] API Gateway: `GET /v1/orchestrator/status` endpoint
- [ ] All channels: progress events pushed real-time

### Phi Chức Năng
- [ ] Global toggle = 1 setting → ALL channels follow
- [ ] Channel-agnostic event system (broadcast once, all channels receive)
- [ ] No per-channel toggle — simplicity first

## Các Bước Thực Hiện
| # | Task | Phụ thuộc | Ước tính | Trạng thái |
|---|------|-----------|----------|------------|
| 1 | Add orchestrator commands to `agent-bridge.js` | - | 45m | ⬜ |
| 2 | Discord: embed formatter for plan + progress | Task 1 | 45m | ⬜ |
| 3 | Discord: reaction-based approval (✅/❌) | Task 2 | 30m | ⬜ |
| 4 | Telegram: inline keyboard for approve/reject | Task 1 | 30m | ⬜ |
| 5 | API Gateway: orchestrate endpoint + header routing | - | 30m | ⬜ |
| 6 | API Gateway: status + cancel endpoints | Task 5 | 20m | ⬜ |
| 7 | Test: submit from Discord → approve → progress → complete | All | 30m | ⬜ |

## Files Cần Tạo/Sửa
- `packages/proxy/src/agent-bridge.js` — [MODIFY] Orchestrator commands
- `packages/proxy/src/discord-relay.js` — [MODIFY] Plan embed + reactions
- `packages/proxy/src/telegram-relay.js` — [MODIFY] Inline keyboard
- `packages/proxy/src/api-gateway.js` — [MODIFY] Orchestrate endpoint

## Tiêu Chí Test
- [ ] Toggle ON in Dashboard → Discord/TG/API GW all route through orchestrator
- [ ] Discord `/rc orchestrator status` → shows ON/OFF + active orchestration info
- [ ] Discord `/rc orchestrate build X` → shows plan embed → approve → runs
- [ ] Telegram `/orchestrator status` → shows status
- [ ] API `POST /v1/chat` with mode ON → auto-routes through orchestrator
- [ ] API `GET /v1/orchestrator/status` → returns current state
- [ ] Progress events visible across all connected channels simultaneously

---
Phase Tiếp Theo: [Phase 06 — Quality: Auto-fix + Guards](phase-06-quality.md)
