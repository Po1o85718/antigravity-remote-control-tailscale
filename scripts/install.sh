#!/bin/bash
# ─────────────────────────────────────────────────────────────────
# Antigravity Remote Control — Install (macOS / Linux)
# Downloads cloudflared, installs dependencies, builds project.
# Run once: chmod +x install.sh && ./install.sh
# ─────────────────────────────────────────────────────────────────
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
CONFIG_DIR="$HOME/.antigravity-remote"
CONFIG_FILE="$CONFIG_DIR/config.json"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}⚡ Antigravity Remote Control — Installer${NC}"
echo ""

# ─── 1. Check Node.js ───
if ! command -v node &> /dev/null; then
    echo -e "${YELLOW}⚠️  Node.js not found. Please install Node.js 18+ first.${NC}"
    echo "   https://nodejs.org/"
    exit 1
fi
echo -e "${GREEN}✅ Node.js $(node -v)${NC}"

# ─── 2. Download cloudflared ───
mkdir -p "$CONFIG_DIR"

CLOUDFLARED_BIN="$CONFIG_DIR/cloudflared"
if [ -f "$CLOUDFLARED_BIN" ]; then
    echo -e "${GREEN}✅ cloudflared already installed${NC}"
else
    echo "📦 Downloading cloudflared..."
    OS=$(uname -s | tr '[:upper:]' '[:lower:]')
    ARCH=$(uname -m)

    if [ "$OS" = "darwin" ]; then
        if [ "$ARCH" = "arm64" ]; then
            URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz"
        else
            URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64.tgz"
        fi
        curl -sL "$URL" -o /tmp/cloudflared.tgz
        tar xzf /tmp/cloudflared.tgz -C "$CONFIG_DIR"
        rm /tmp/cloudflared.tgz
    else
        if [ "$ARCH" = "x86_64" ]; then
            URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
        else
            URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
        fi
        curl -sL "$URL" -o "$CLOUDFLARED_BIN"
    fi
    chmod +x "$CLOUDFLARED_BIN"
    echo -e "${GREEN}✅ cloudflared installed${NC}"
fi

# ─── 3. Install dependencies ───
echo "📦 Installing dependencies..."
cd "$PROJECT_DIR"
npm install --silent 2>/dev/null || npm install
echo -e "${GREEN}✅ Dependencies installed${NC}"

# ─── 4. Build ───
echo "🔨 Building project..."
npm run build
echo -e "${GREEN}✅ Build complete${NC}"

# ─── 5. Generate config ───
if [ -f "$CONFIG_FILE" ]; then
    echo -e "${GREEN}✅ Config already exists: $CONFIG_FILE${NC}"
else
    USER_ID=$(head -c 6 /dev/urandom | xxd -p | head -c 8)
    SECRET=$(head -c 16 /dev/urandom | xxd -p)
    cat > "$CONFIG_FILE" << EOF
{
  "userId": "$USER_ID",
  "secret": "$SECRET",
  "port": 3170,
  "gatewayBase": "https://antigravity-remote.pages.dev",
  "projectDir": "$PROJECT_DIR"
}
EOF
    echo -e "${GREEN}✅ Config created: $CONFIG_FILE${NC}"
    echo -e "   userId: ${CYAN}$USER_ID${NC}"
    echo -e "   Your fixed URL will be: ${CYAN}https://antigravity-remote.pages.dev/$USER_ID${NC}"
fi

echo ""
echo -e "${GREEN}🎉 Installation complete!${NC}"
echo ""
echo -e "To start: ${CYAN}$SCRIPT_DIR/start.sh${NC}"
