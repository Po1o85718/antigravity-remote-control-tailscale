#!/bin/bash
# ─────────────────────────────────────────────────────────────────
# Antigravity Remote Control — Start (macOS / Linux)
# Starts proxy + cloudflared tunnel + registers with gateway.
# Run: ./start.sh
# Stop: Ctrl+C
# ─────────────────────────────────────────────────────────────────
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
CONFIG_DIR="$HOME/.antigravity-remote"
CONFIG_FILE="$CONFIG_DIR/config.json"
CLOUDFLARED_BIN="$CONFIG_DIR/cloudflared"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
RED='\033[0;31m'
NC='\033[0m'

# ─── Check prerequisites ───
if [ ! -f "$CONFIG_FILE" ]; then
    echo -e "${RED}❌ Config not found. Run install.sh first.${NC}"
    exit 1
fi

if [ ! -f "$CLOUDFLARED_BIN" ]; then
    echo -e "${RED}❌ cloudflared not found. Run install.sh first.${NC}"
    exit 1
fi

# ─── Read config ───
USER_ID=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$CONFIG_FILE','utf8')).userId)")
SECRET=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$CONFIG_FILE','utf8')).secret)")
PORT=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$CONFIG_FILE','utf8')).port||3170)")
GATEWAY=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$CONFIG_FILE','utf8')).gatewayBase)")

echo -e "${CYAN}⚡ Antigravity Remote Control${NC}"
echo -e "   User: ${CYAN}$USER_ID${NC}"
echo -e "   Port: ${CYAN}$PORT${NC}"
echo ""

# ─── Cleanup on exit ───
PROXY_PID=""
TUNNEL_PID=""
cleanup() {
    echo ""
    echo -e "${YELLOW}🛑 Shutting down...${NC}"
    [ -n "$TUNNEL_PID" ] && kill "$TUNNEL_PID" 2>/dev/null
    [ -n "$PROXY_PID" ] && kill "$PROXY_PID" 2>/dev/null
    wait 2>/dev/null
    echo -e "${GREEN}✅ Stopped${NC}"
    exit 0
}
trap cleanup SIGINT SIGTERM

# ─── 1. Start Proxy ───
echo -e "🔌 Starting proxy on port $PORT..."
PORTA_PORT=$PORT \
PORTA_HOST=127.0.0.1 \
PORTA_CORS_ORIGINS="*" \
PORTA_STATIC_DIR="$PROJECT_DIR/dist/web" \
node "$PROJECT_DIR/dist/proxy/server.js" &
PROXY_PID=$!

# Wait for proxy to be ready
for i in $(seq 1 30); do
    if curl -s "http://127.0.0.1:$PORT/api/status" > /dev/null 2>&1; then
        break
    fi
    sleep 0.5
done
echo -e "${GREEN}✅ Proxy running (PID: $PROXY_PID)${NC}"

# ─── 2. Start Tunnel ───
echo -e "🌐 Starting tunnel..."
TUNNEL_LOG=$(mktemp)
"$CLOUDFLARED_BIN" tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate 2>"$TUNNEL_LOG" &
TUNNEL_PID=$!

# Wait for tunnel URL
TUNNEL_URL=""
for i in $(seq 1 60); do
    TUNNEL_URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -1)
    if [ -n "$TUNNEL_URL" ]; then
        break
    fi
    sleep 1
done
rm -f "$TUNNEL_LOG"

if [ -z "$TUNNEL_URL" ]; then
    echo -e "${RED}❌ Failed to get tunnel URL${NC}"
    cleanup
    exit 1
fi
echo -e "${GREEN}✅ Tunnel: ${CYAN}$TUNNEL_URL${NC}"

# ─── 3. Register with Gateway ───
echo -e "📡 Registering with gateway..."
RESPONSE=$(curl -s -X POST "$GATEWAY/api/register" \
    -H "Content-Type: application/json" \
    -d "{\"userId\":\"$USER_ID\",\"tunnelUrl\":\"$TUNNEL_URL\",\"secret\":\"$SECRET\"}")

GATEWAY_URL=$(echo "$RESPONSE" | node -e "
    let d=''; process.stdin.on('data',c=>d+=c);
    process.stdin.on('end',()=>{
        try{const j=JSON.parse(d);console.log(j.gatewayUrl||'')}
        catch{console.log('')}
    })
")

if [ -n "$GATEWAY_URL" ]; then
    echo -e "${GREEN}✅ Gateway: ${CYAN}$GATEWAY_URL${NC}"
else
    echo -e "${YELLOW}⚠️  Gateway registration failed. Using tunnel URL directly.${NC}"
    GATEWAY_URL="$TUNNEL_URL"
fi

# ─── 4. Display info ───
echo ""
echo -e "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo -e "${GREEN}🎮 Antigravity Remote Control is RUNNING${NC}"
echo -e "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo -e "  📱 Open on phone: ${CYAN}$GATEWAY_URL${NC}"
echo -e "  🔗 Tunnel:        ${CYAN}$TUNNEL_URL${NC}"
echo -e "  🖥️  Local:         ${CYAN}http://127.0.0.1:$PORT${NC}"
echo ""
echo -e "  Press ${YELLOW}Ctrl+C${NC} to stop"
echo ""

# ─── 5. Auto-open browser ───
if command -v open &> /dev/null; then
    open "http://127.0.0.1:$PORT"
elif command -v xdg-open &> /dev/null; then
    xdg-open "http://127.0.0.1:$PORT"
fi

# ─── Keep alive ───
wait
