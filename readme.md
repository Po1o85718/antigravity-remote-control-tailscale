# 🎮 Antigravity Remote Control

> **This is a community-maintained fork** of [hasugoii/antigravity-remote-control](https://open-vsx.org/extension/hasugoii/antigravity-remote-control) with added **Tailscale tunnel support**. Original work by [@hasugoii](https://github.com/hasugoii), licensed MIT.

**[English](#english) · [Tiếng Việt](#tiếng-việt) · [中文](#中文) · [日本語](#日本語)**

---

<a id="english"></a>

## 🇬🇧 English

> **Your IDE, everywhere.** Control Antigravity from your phone — send prompts, accept changes, manage workspaces, and let AI agents code while you grab coffee.

### ⚡ 30 Seconds to Start

```
1. Ctrl+Shift+R    → Enable Remote Control
2. Scan QR code    → With your phone camera
3. 📱 You're in    → Full dashboard from anywhere
```

No app to install. No account needed. Just **scan and go**.

### 📱 Full IDE on Your Phone

| | Feature | What you get |
|---|---------|-------------|
| 💬 | **Live AI Chat** | Send prompts, accept/reject changes, full syntax highlighting & diffs |
| 📎 | **Media Attachments** | Snap a bug photo, send images, PDFs, code files — straight to AI |
| 🖥️ | **Multi-Workspace** | Auto-detects all instances, switch & create workspaces |
| 📊 | **Resource Monitor** | CPU, RAM, Disk — animated charts, per-workspace breakdown |
| 🔀 | **Source Control** | Git status, side-by-side diffs, stage, commit, push — all mobile |
| 👤 | **Profile Manager** | Switch Google accounts without logging out |
| 🔔 | **Push Notifications** | Agent done? Needs approval? You'll know instantly |

### 🚀 Power Features

| | Feature | What it does |
|---|---------|-------------|
| 🧠 | **Headless LS** | Run AI agents without the IDE UI — launch, kill, monitor from dashboard |
| 🤖 | **Agent Bridge** | Connect Discord/Telegram bots to your IDE via WebSocket relay |
| 🔌 | **API Gateway** | OpenAI-compatible API — use with LangChain, n8n, OpenClaw |
| ⚙️ | **Custom CSS** | Override dashboard styles to match your taste |
| 🌍 | **Default Model** | Set preferred AI model for all sessions |

### 🐉 Tailscale Mode (Added in this fork)

| | | |
|---|---|---|
| 🐉 | **Tailscale Tunnel** | Use your existing Tailnet — no Cloudflare account needed |

Select **Tailscale** in the Tunnel settings panel. Requires:
1. [Tailscale](https://tailscale.com/download) installed and authenticated on your device
2. `tailscale` available on your `PATH`

The tunnel runs `tailscale serve <port>` and exposes your dashboard at your machine's `*.ts.net` address. The serve configuration is cleaned up automatically when you toggle Remote Control off.

### 🔐 Secure By Default

- **Cloudflare Tunnel** — end-to-end encrypted, works through any firewall
- **Tailscale Tunnel** — private Tailnet, only accessible to your authorized devices
- **Optional PIN** — hashed with SHA-256, never stored in plaintext
- **Rate limiting** + input validation on all endpoints

### 🦁🪽 Tiger With Wings: **+ Agent Auto Approve**

Install **[Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)** and your AI agent becomes **fully autonomous**:

- 🤖 AAA clicks **Accept, Run, Continue** — everything, automatically
- 📱 You **monitor from your phone** with full dashboard
- ☕ Walk away. Come back to **finished work**

> 🔥 Your AI agent codes. AAA clicks. You watch from the couch.
>
> 👉 **[Get Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)**

### 📦 Install

Search **"Antigravity Remote Control"** in Extensions, or:

👉 **[Install from Open VSX](https://open-vsx.org/extension/hasugoii/antigravity-remote-control)**

### 🙏 Acknowledgments

- **[hasugoii](https://github.com/hasugoii)** — original extension author (MIT License)
- UI/UX inspiration from **[Antigravity Deck](https://github.com/tysonnbt/Antigravity-Deck)** by [@tysonnbt](https://github.com/tysonnbt) — a standalone remote control app with excellent design. If you prefer a standalone app, check it out.

---

<a id="tiếng-việt"></a>

## 🇻🇳 Tiếng Việt

> **IDE của bạn, ở mọi nơi.** Điều khiển Antigravity từ điện thoại — gửi prompt, chấp nhận thay đổi, quản lý workspace, để AI agent code trong khi bạn đi pha cà phê.

### ⚡ 30 Giây Để Bắt Đầu

1. **`Ctrl+Shift+R`** → Bật Remote Control
2. **Quét QR code** → Bằng camera điện thoại
3. 📱 **Vào dashboard** → Điều khiển từ mọi nơi

### ✨ Tính Năng Chính

- 💬 **Chat AI** — gửi prompt, xem response, accept/reject thay đổi
- 📎 **Gửi ảnh/file** — chụp ảnh bug, gửi thẳng vào conversation
- 🖥️ **Multi-Workspace** — tự phát hiện, chuyển đổi, tạo workspace mới
- 📊 **Resource Monitor** — CPU, RAM, disk theo thời gian thực
- 🔀 **Source Control** — git status, diff, commit, push từ mobile
- 🤖 **Agent Bridge** — kết nối Discord/Telegram bot
- 🔌 **API Gateway** — tương thích OpenAI API
- 🔔 **Push Notifications** — thông báo khi agent xong việc

### 🦁🪽 Mạnh Hơn Với Agent Auto Approve

Dùng thêm **[Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)** để AI agent chạy **hoàn toàn tự động** — bạn chỉ cần giám sát từ điện thoại.

> 👉 **[Cài Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)**

### 🙏 Lời Cảm Ơn

Giao diện và ý tưởng tính năng lấy cảm hứng từ **[Antigravity Deck](https://github.com/tysonnbt/Antigravity-Deck)** của [@tysonnbt](https://github.com/tysonnbt).

---

<a id="中文"></a>

## 🇨🇳 中文

> **你的 IDE，随处可用。** 从手机远程控制 Antigravity — 发送提示词、审核变更、管理工作区，让 AI Agent 自动编程。

### ⚡ 30 秒上手

1. **`Ctrl+Shift+R`** → 开启远程控制
2. **扫描 QR 码** → 用手机相机
3. 📱 **进入仪表盘** → 轻松远程操控

### ✨ 核心功能

- 💬 **AI 对话** — 发送提示词、查看回复、接受/拒绝变更
- 📎 **发送图片/文件** — 截图、照片直接发送到 AI 对话
- 🖥️ **多工作区** — 自动检测、切换、创建新工作区
- 📊 **资源监控** — 实时 CPU、内存、磁盘
- 🔀 **源代码管理** — 手机上 git status、diff、commit、push
- 🤖 **Agent Bridge** — 连接 Discord/Telegram 机器人
- 🔌 **API 网关** — 兼容 OpenAI API

### 🦁🪽 搭配 Agent Auto Approve 更强大

安装 **[Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)** 让 AI Agent **全自动**运行 — 你只需手机监控。

> 👉 **[安装 Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)**

### 🙏 致谢

界面设计受 **[Antigravity Deck](https://github.com/tysonnbt/Antigravity-Deck)** ([@tysonnbt](https://github.com/tysonnbt)) 启发。

---

<a id="日本語"></a>

## 🇯🇵 日本語

> **あなたの IDE を、どこからでも。** スマートフォンから Antigravity を操作 — プロンプト送信、コード変更の承認、ワークスペース管理、AI エージェントが自動でコーディング。

### ⚡ 30 秒で開始

1. **`Ctrl+Shift+R`** → リモートコントロールを有効化
2. **QR コードをスキャン** → スマートフォンのカメラで
3. 📱 **ダッシュボードにアクセス** → どこからでも操作可能

### ✨ 主な機能

- 💬 **AI チャット** — プロンプト送信、承認/却下、シンタックスハイライト
- 📎 **画像・ファイル送信** — バグのスクリーンショットを直接送信
- 🖥️ **マルチワークスペース** — 自動検出、切り替え、新規作成
- 📊 **リソースモニター** — CPU、メモリ、ディスクをリアルタイム表示
- 🔀 **ソース管理** — モバイルから git status、diff、commit、push
- 🤖 **Agent Bridge** — Discord/Telegram ボットと連携
- 🔌 **API ゲートウェイ** — OpenAI API 互換

### 🦁🪽 Agent Auto Approve と組み合わせて最強に

**[Agent Auto Approve](https://open-vsx.org/extension/hasugoii/agent-auto-approve)** を追加 → AI エージェントが**完全自動**で稼働、スマートフォンから監視するだけ。

> 👉 **[Agent Auto Approve をインストール](https://open-vsx.org/extension/hasugoii/agent-auto-approve)**

### 🙏 謝辞

UI/UX デザインは **[Antigravity Deck](https://github.com/tysonnbt/Antigravity-Deck)** ([@tysonnbt](https://github.com/tysonnbt)) からインスピレーションを得ました。

---

**Original extension by [hasugoii](https://open-vsx.org/namespace/hasugoii)** · Part of the **Antigravity Extensions** family

**This fork** maintained by [marco-mcfarren](https://github.com/marco-mcfarren) · Adds Tailscale tunnel mode
