# ─────────────────────────────────────────────────────────────────
# Antigravity Remote Control — Start (Windows)
# Starts proxy + cloudflared tunnel + registers with gateway.
# Run: .\start.ps1
# Stop: Ctrl+C
# ─────────────────────────────────────────────────────────────────
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$ConfigDir = Join-Path $env:USERPROFILE ".antigravity-remote"
$ConfigFile = Join-Path $ConfigDir "config.json"
$CloudflaredBin = Join-Path $ConfigDir "cloudflared.exe"

# ─── Check prerequisites ───
if (-not (Test-Path $ConfigFile)) {
    Write-Host "❌ Config not found. Run install.ps1 first." -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $CloudflaredBin)) {
    Write-Host "❌ cloudflared not found. Run install.ps1 first." -ForegroundColor Red
    exit 1
}

# ─── Read config ───
$config = Get-Content $ConfigFile -Raw | ConvertFrom-Json
$userId = $config.userId
$secret = $config.secret
$port = if ($config.port) { $config.port } else { 3170 }
$gateway = $config.gatewayBase

Write-Host "⚡ Antigravity Remote Control" -ForegroundColor Cyan
Write-Host "   User: $userId" -ForegroundColor Cyan
Write-Host "   Port: $port" -ForegroundColor Cyan
Write-Host ""

# ─── Track processes for cleanup ───
$proxyJob = $null
$tunnelProcess = $null

function Stop-All {
    Write-Host ""
    Write-Host "🛑 Shutting down..." -ForegroundColor Yellow
    if ($tunnelProcess -and -not $tunnelProcess.HasExited) {
        Stop-Process -Id $tunnelProcess.Id -Force -ErrorAction SilentlyContinue
    }
    if ($proxyJob) {
        Stop-Job $proxyJob -ErrorAction SilentlyContinue
        Remove-Job $proxyJob -Force -ErrorAction SilentlyContinue
    }
    Write-Host "✅ Stopped" -ForegroundColor Green
}

# Register cleanup on Ctrl+C
$null = Register-EngineEvent -SourceIdentifier PowerShell.Exiting -Action { Stop-All }

try {
    # ─── 1. Start Proxy ───
    Write-Host "🔌 Starting proxy on port $port..."

    $env:PORTA_PORT = $port
    $env:PORTA_HOST = "127.0.0.1"
    $env:PORTA_CORS_ORIGINS = "*"
    $env:PORTA_STATIC_DIR = Join-Path $ProjectDir "dist" "web"

    $proxyEntry = Join-Path $ProjectDir "dist" "proxy" "server.js"
    $proxyJob = Start-Job -ScriptBlock {
        param($entry, $p, $staticDir)
        $env:PORTA_PORT = $p
        $env:PORTA_HOST = "127.0.0.1"
        $env:PORTA_CORS_ORIGINS = "*"
        $env:PORTA_STATIC_DIR = $staticDir
        node $entry 2>&1
    } -ArgumentList $proxyEntry, $port, (Join-Path $ProjectDir "dist" "web")

    # Wait for proxy to be ready
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $null = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/status" -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
            $ready = $true
            break
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $ready) {
        Write-Host "⚠️  Proxy may not be ready yet, continuing..." -ForegroundColor Yellow
    } else {
        Write-Host "✅ Proxy running" -ForegroundColor Green
    }

    # ─── 2. Start Tunnel ───
    Write-Host "🌐 Starting tunnel..."

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $CloudflaredBin
    $psi.Arguments = "tunnel --url http://127.0.0.1:$port --no-autoupdate"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardError = $true
    $psi.RedirectStandardOutput = $true
    $psi.CreateNoWindow = $true
    $tunnelProcess = [System.Diagnostics.Process]::Start($psi)

    # Wait for tunnel URL from stderr
    $tunnelUrl = ""
    $deadline = (Get-Date).AddSeconds(60)
    $reader = $tunnelProcess.StandardError
    while ((Get-Date) -lt $deadline -and -not $tunnelProcess.HasExited) {
        if ($reader.Peek() -ge 0) {
            $line = $reader.ReadLine()
            if ($line -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
                $tunnelUrl = $Matches[1]
                break
            }
        } else {
            Start-Sleep -Milliseconds 500
        }
    }

    if (-not $tunnelUrl) {
        Write-Host "❌ Failed to get tunnel URL" -ForegroundColor Red
        Stop-All
        exit 1
    }
    Write-Host "✅ Tunnel: $tunnelUrl" -ForegroundColor Green

    # ─── 3. Register with Gateway ───
    Write-Host "📡 Registering with gateway..."
    $body = @{
        userId    = $userId
        tunnelUrl = $tunnelUrl
        secret    = $secret
    } | ConvertTo-Json

    $gatewayUrl = ""
    try {
        $response = Invoke-RestMethod -Uri "$gateway/api/register" -Method Post `
            -ContentType "application/json" -Body $body -TimeoutSec 10
        if ($response.ok -and $response.gatewayUrl) {
            $gatewayUrl = $response.gatewayUrl
        }
    } catch {
        Write-Host "⚠️  Gateway registration failed: $_" -ForegroundColor Yellow
    }

    if ($gatewayUrl) {
        Write-Host "✅ Gateway: $gatewayUrl" -ForegroundColor Green
    } else {
        $gatewayUrl = $tunnelUrl
        Write-Host "⚠️  Using tunnel URL directly" -ForegroundColor Yellow
    }

    # ─── 4. Display info ───
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
    Write-Host "🎮 Antigravity Remote Control is RUNNING" -ForegroundColor Green
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  📱 Open on phone: $gatewayUrl" -ForegroundColor Cyan
    Write-Host "  🔗 Tunnel:        $tunnelUrl" -ForegroundColor Cyan
    Write-Host "  🖥️  Local:         http://127.0.0.1:$port" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  Press Ctrl+C to stop" -ForegroundColor Yellow
    Write-Host ""

    # ─── 5. Auto-open browser ───
    Start-Process "http://127.0.0.1:$port"

    # ─── Keep alive ───
    while (-not $tunnelProcess.HasExited) {
        Start-Sleep -Seconds 2
        # Check proxy job
        if ($proxyJob.State -eq "Failed") {
            Write-Host "⚠️  Proxy crashed. Restarting..." -ForegroundColor Yellow
            $proxyJob = Start-Job -ScriptBlock {
                param($entry, $p, $staticDir)
                $env:PORTA_PORT = $p; $env:PORTA_HOST = "127.0.0.1"
                $env:PORTA_CORS_ORIGINS = "*"; $env:PORTA_STATIC_DIR = $staticDir
                node $entry 2>&1
            } -ArgumentList $proxyEntry, $port, (Join-Path $ProjectDir "dist" "web")
        }
    }
} finally {
    Stop-All
}
