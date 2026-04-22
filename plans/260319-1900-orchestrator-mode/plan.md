# Plan: Orchestrator Mode (Smart Toggle)
Tạo: 2026-03-19
Trạng thái: 🟡 Đang Thực Hiện

## Tổng Quan
Orchestrator = toggleable mode của RC. Khi ON, complex tasks tự động decompose thành subtasks → execute song song theo wave-based dependency DAG. Khi OFF, mọi thứ hoạt động bình thường.

**Research:** Dựa trên phân tích Deck + GSD framework → 64% token savings vs Deck.

**Toggle:** 1 global setting trong Dashboard Settings → apply cho TẤT CẢ channels (Dashboard, Discord, Telegram, API GW). Không toggle riêng từng channel.

## Tech Stack
- Proxy (backend): Node.js CommonJS (giống codebase hiện tại)
- Web (frontend): Next.js + React + Tailwind (giống codebase hiện tại)
- Build: esbuild (giống codebase hiện tại)

## Các Phase

| Phase | Tên | Trạng thái | Tiến độ | Ước tính |
|-------|-----|------------|---------|----------|
| 01 | Core Engine + Smart Classify | ✅ Done | 100% | 2 sessions |
| 02 | Planner + YAML Parser | ✅ Done | 100% | 2 sessions |
| 03 | Wave Engine + FileLock | ✅ Done | 100% | 2 sessions |
| 04 | Dashboard UI (Toggle + Plan View) | ✅ Done | 100% | 3 sessions |
| 05 | Channel Integration (Discord/TG/API GW) | ✅ Done | 100% | 2 sessions |
| 06 | Quality: Auto-fix + Guards + Verify | ✅ Done | 100% | 2 sessions |

## Architecture Summary

```
[OFF] message → cascade.sendMessage() → AI response
[ON]  message → localClassify()
        ├── DIRECT → cascade (same as OFF)
        ├── COMPLEX → plan → approve → wave execute  
        └── UNCERTAIN → AI classify → route
```

## Files Overview

### NEW files (3 proxy + 2 web)
| File | Package | Purpose |
|------|---------|---------|
| `orchestrator.js` | proxy/src | Core: classify, plan, wave, file lock |
| `orchestrator-planner.js` | proxy/src | Planner prompt + YAML parser |
| `orchestrator-wave.js` | proxy/src | Wave engine + execution monitor |
| `orchestrator-view.tsx` | web/components | Dashboard: toggle, plan, progress |
| `orchestrator-api.ts` | web/lib | Client API helpers |

### MODIFIED files (~100 lines total)
| File | Change | Lines |
|------|--------|:---:|
| `config.js` | Add orchestrator to DEFAULT_SETTINGS | ~15 |
| `routes.js` | Add `/api/orchestrator/*` endpoints | ~35 |
| `ws.js` | Handle `orch_*` message types | ~15 |
| `agent-bridge.js` | Forward orchestrate command | ~10 |
| `api-gateway.js` | Orchestrate endpoint + header | ~15 |
| `app-sidebar.tsx` | Orchestrator tab + toggle badge | ~15 |

## Lệnh Nhanh
- Bắt đầu Phase 1: `/code phase-01`
- Kiểm tra tiến độ: `/next`
- Research context: `/recap`
