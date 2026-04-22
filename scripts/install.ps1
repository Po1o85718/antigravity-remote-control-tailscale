# ─────────────────────────────────────────────────────────────────
# Antigravity Remote Control — Install (Windows)
# Downloads cloudflared, installs dependencies, builds project.
# Run once: .\install.ps1
# ─────────────────────────────────────────────────────────────────
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$ConfigDir = Join-Path $env:USERPROFILE ".antigravity-remote"
$ConfigFile = Join-Path $ConfigDir "config.json"

Write-Host "⚡ Antigravity Remote Control — Installer" -ForegroundColor Cyan
Write-Host ""

# ─── 1. Check Node.js ───
try {
    $nodeVersion = node -v 2>$null
    Write-Host "✅ Node.js $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "⚠️  Node.js not found. Please install Node.js 18+ first." -ForegroundColor Yellow
    Write-Host "   https://nodejs.org/"
    exit 1
}

# ─── 2. Download cloudflared ───
if (-not (Test-Path $ConfigDir)) { New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null }

$CloudflaredBin = Join-Path $ConfigDir "cloudflared.exe"
if (Test-Path $CloudflaredBin) {
    Write-Host "✅ cloudflared already installed" -ForegroundColor Green
} else {
    Write-Host "📦 Downloading cloudflared..."
    $arch = if ([Environment]::Is64BitOperatingSystem) { "amd64" } else { "386" }
    $url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-$arch.exe"
    Invoke-WebRequest -Uri $url -OutFile $CloudflaredBin -UseBasicParsing
    Write-Host "✅ cloudflared installed" -ForegroundColor Green
}

# ─── 3. Install dependencies ───
Write-Host "📦 Installing dependencies..."
Push-Location $ProjectDir
npm install --silent 2>$null
if ($LASTEXITCODE -ne 0) { npm install }
Pop-Location
Write-Host "✅ Dependencies installed" -ForegroundColor Green

# ─── 4. Build ───
Write-Host "🔨 Building project..."
Push-Location $ProjectDir
npm run build
Pop-Location
Write-Host "✅ Build complete" -ForegroundColor Green

# ─── 5. Generate config ───
if (Test-Path $ConfigFile) {
    Write-Host "✅ Config already exists: $ConfigFile" -ForegroundColor Green
} else {
    $userId = -join ((48..57) + (97..122) | Get-Random -Count 8 | ForEach-Object { [char]$_ })
    $secret = -join ((48..57) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    $config = @{
        userId     = $userId
        secret     = $secret
        port       = 3170
        gatewayBase = "https://antigravity-remote.pages.dev"
        projectDir = $ProjectDir -replace '\\', '/'
    } | ConvertTo-Json -Depth 2
    Set-Content -Path $ConfigFile -Value $config -Encoding UTF8
    Write-Host "✅ Config created: $ConfigFile" -ForegroundColor Green
    Write-Host "   userId: $userId" -ForegroundColor Cyan
    Write-Host "   Your fixed URL: https://antigravity-remote.pages.dev/$userId" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "🎉 Installation complete!" -ForegroundColor Green
Write-Host ""

# ─── 6. Create Desktop shortcut ───
$DesktopPath = [Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $DesktopPath "Start Remote.lnk"
if (-not (Test-Path $ShortcutPath)) {
    try {
        $WShell = New-Object -ComObject WScript.Shell
        $Shortcut = $WShell.CreateShortcut($ShortcutPath)
        $Shortcut.TargetPath = "powershell.exe"
        $Shortcut.Arguments = "-ExecutionPolicy Bypass -File `"$ScriptDir\start.ps1`""
        $Shortcut.WorkingDirectory = $ProjectDir
        $Shortcut.Description = "Start Antigravity Remote Control"
        $Shortcut.Save()
        Write-Host "✅ Desktop shortcut created: Start Remote.lnk" -ForegroundColor Green
    } catch {
        Write-Host "⚠️  Could not create desktop shortcut: $_" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "🚀 Quick start:" -ForegroundColor Cyan
Write-Host "   1. Double-click 'Start Remote' on Desktop" -ForegroundColor White
Write-Host "   2. Or run: $ScriptDir\start.ps1" -ForegroundColor White
