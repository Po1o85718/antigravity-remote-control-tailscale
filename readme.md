# Antigravity Remote Control — Tailscale Fork

> **Community fork** of [hasugoii/antigravity-remote-control](https://open-vsx.org/extension/hasugoii/antigravity-remote-control) with added **Tailscale tunnel support**.
> Original work by [@hasugoii](https://github.com/hasugoii), MIT License.

Remote-control Antigravity IDE from your phone. One-click tunnel, QR code, real-time chat.

---

## Quick Start

```
1. Ctrl+Shift+R    → Enable Remote Control
2. Scan QR code    → With your phone camera
3. You're in       → Full dashboard from anywhere
```

No app to install. No account needed. Just scan and go.

---

## Features

| Feature | Description |
|---------|-------------|
| **Live AI Chat** | Send prompts, accept/reject changes, full syntax highlighting and diffs |
| **Media Attachments** | Snap a bug photo, send images, PDFs, code files — straight to AI |
| **Multi-Workspace** | Auto-detects all instances, switch and create workspaces |
| **Resource Monitor** | CPU, RAM, Disk — animated charts, per-workspace breakdown |
| **Source Control** | Git status, side-by-side diffs, stage, commit, push — all mobile |
| **Push Notifications** | Agent done? Needs approval? You'll know instantly |

### Power Features

| Feature | Description |
|---------|-------------|
| **Headless LS** | Run AI agents without the IDE UI — launch, kill, monitor from dashboard |
| **Agent Bridge** | Connect Discord/Telegram bots to your IDE via WebSocket relay |
| **API Gateway** | OpenAI-compatible API — use with LangChain, n8n, and similar tools |
| **Custom CSS** | Override dashboard styles to match your taste |

---

## Tunnel Modes

Open **Settings** (`Ctrl+Shift+R` → gear icon) and choose a tunnel mode:

### Quick (default)
Random Cloudflare URL — no setup needed. Instant, works through any firewall.

### Named
Permanent custom domain via Cloudflare Tunnel. Requires a domain on Cloudflare DNS.
Use **Auto Setup** to configure everything in one click.

### Tailscale *(added in this fork)*
Private tunnel via your Tailnet — no Cloudflare account needed.

**Requirements:**
1. [Tailscale](https://tailscale.com/download) installed and authenticated on your machine
2. `tailscale` available on your `PATH`

Runs `tailscale serve <port>` and exposes your dashboard at your machine's `*.ts.net` address.
The serve configuration is cleaned up automatically when Remote Control is toggled off.

---

## Security

- **Cloudflare Tunnel** — end-to-end encrypted, works through any firewall
- **Tailscale Tunnel** — private Tailnet, only accessible to your authorized devices
- **Optional PIN** — hashed with SHA-256, never stored in plaintext
- **Rate limiting** and input validation on all endpoints

---

## Agent Auto Approve

Install **[Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)** and your AI agent becomes fully autonomous:

- AAA clicks **Accept, Run, Continue** automatically
- Monitor from your phone with full dashboard
- Walk away and come back to finished work

---

## Install

**This fork (VSIX):** Download `antigravity-remote-control-tailscale.vsix` from [Releases](../../releases) and install via:
```
Extensions panel → ··· menu → Install from VSIX
```

**Original extension:** Search `"Antigravity Remote Control"` in Extensions, or install from [Open VSX](https://open-vsx.org/extension/hasugoii/antigravity-remote-control).

---

## Acknowledgments

- **[hasugoii](https://github.com/hasugoii)** — original extension author (MIT License, 2025)
- UI/UX inspiration from **[Antigravity Deck](https://github.com/tysonnbt/Antigravity-Deck)** by [@tysonnbt](https://github.com/tysonnbt)

---

**Original extension by [hasugoii](https://open-vsx.org/namespace/hasugoii)** · Part of the Antigravity Extensions family

**This fork maintained by [marco-mcfarren](https://github.com/marco-mcfarren)** · Adds Tailscale tunnel mode
