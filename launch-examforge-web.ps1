#!/usr/bin/pwsh
# ExamForge Web Launcher (Windows)
# Launch with: ./launch-examforge-web.ps1  or  script.bat

$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
if (-not $ScriptDir) { $ScriptDir = (Get-Location).Path }

$ViteHost = '0.0.0.0'
$VitePort = 5173
$ViteUrl  = "http://localhost:${VitePort}"
$LogDir   = Join-Path $env:TEMP 'examforge'
$OutLog   = Join-Path $LogDir 'vite-out.log'
$ErrLog   = Join-Path $LogDir 'vite-err.log'

function Write-Header {
    Write-Host "============================================================================" -ForegroundColor Green
    Write-Host "Launching ExamForge Web..." -ForegroundColor Green
    Write-Host "============================================================================" -ForegroundColor Green
    Write-Host ""
}

function Test-PortOpen {
    param(
        [string]$ComputerName = '127.0.0.1',
        [int]$Port = 5173
    )
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect($ComputerName, $Port, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(500, $false) -and $client.Connected) {
            return $true
        }
        return $false
    }
    catch {
        return $false
    }
    finally {
        $client.Close()
    }
}

function Stop-ProcessTree {
    param([int]$ProcessId)
    try {
        & taskkill.exe /F /T /PID $ProcessId 2>$null | Out-Null
    }
    catch {
        # Ignore - process may already have exited
    }
}

Write-Header

# ---------------------------------------------------------------------------
# Node.js check
# ---------------------------------------------------------------------------
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Host "ERROR: Node.js is not installed or not in PATH." -ForegroundColor Red
    exit 1
}

$nodeVersionRaw = (& node --version 2>$null)
if (-not $nodeVersionRaw) {
    Write-Host "ERROR: Could not determine Node.js version." -ForegroundColor Red
    exit 1
}
$nodeVersionRaw = $nodeVersionRaw.Trim().TrimStart('v')
Write-Host "Node.js version: v$nodeVersionRaw"

try {
    $v = [version]$nodeVersionRaw
    $supported = (($v.Major -eq 20 -and $v.Minor -ge 19) -or ($v.Major -gt 22) -or ($v.Major -eq 22 -and $v.Minor -ge 12))
    if (-not $supported) {
        Write-Host "WARNING: Vite requires Node.js 20.19+ or 22.12+. Current: v$nodeVersionRaw" -ForegroundColor Yellow
        Write-Host "Continuing anyway, but may experience issues..." -ForegroundColor Yellow
    }
}
catch {
    Write-Host "WARNING: Could not parse Node.js version '$nodeVersionRaw'." -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# data/ directory + .gitignore
# ---------------------------------------------------------------------------
$dataDir = Join-Path $ScriptDir 'data'
if (-not (Test-Path $dataDir)) {
    New-Item -ItemType Directory -Path $dataDir | Out-Null
    Write-Host "Created data directory: $dataDir"
}

$gitignore = Join-Path $ScriptDir '.gitignore'
if (Test-Path $gitignore) {
    $lines = Get-Content -Path $gitignore -ErrorAction SilentlyContinue
    if (-not ($lines | Where-Object { $_.Trim() -eq 'data/' })) {
        Add-Content -Path $gitignore -Value 'data/'
        Write-Host "Added data/ to .gitignore"
    }
}
else {
    Set-Content -Path $gitignore -Value 'data/'
    Write-Host "Created .gitignore with data/"
}

# ---------------------------------------------------------------------------
# node_modules check
# ---------------------------------------------------------------------------
$nodeModules = Join-Path $ScriptDir 'node_modules'
if (-not (Test-Path $nodeModules)) {
    Write-Host "Installing npm dependencies..."
    Push-Location $ScriptDir
    try { & npm install } finally { Pop-Location }
}

# ---------------------------------------------------------------------------
# Launch
# ---------------------------------------------------------------------------
if (Test-PortOpen -ComputerName 'localhost' -Port $VitePort) {
    Write-Host "Vite dev server is already running on port $VitePort"
    Write-Host ""
    Write-Host "ExamForge is already available at: $ViteUrl" -ForegroundColor Green
    Write-Host "Reuse the existing tab; not opening a duplicate."
    Write-Host "If no tab is open, visit: $ViteUrl"
    exit 0
}

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir | Out-Null
}
Remove-Item $OutLog, $ErrLog -ErrorAction SilentlyContinue

Write-Host "Starting Vite dev server on $ViteUrl ..."
Write-Host ""

$proc = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList "/c npm run dev -- --host $ViteHost --port $VitePort --bypass-lock" `
    -WorkingDirectory $ScriptDir `
    -PassThru -NoNewWindow `
    -RedirectStandardOutput $OutLog `
    -RedirectStandardError $ErrLog

# Wait until the server is actually listening (up to 60 seconds)
$ready = $false
for ($i = 0; $i -lt 120; $i++) {
    if ($proc.HasExited) { break }
    if (Test-PortOpen -ComputerName 'localhost' -Port $VitePort) {
        $ready = $true
        break
    }
    Start-Sleep -Milliseconds 500
}

if (-not $ready) {
    Write-Host "ERROR: Vite failed to start." -ForegroundColor Red
    Write-Host ""
    Write-Host "--- Vite output ---"
    if (Test-Path $OutLog) { Get-Content $OutLog -ErrorAction SilentlyContinue | Select-Object -Last 40 }
    if (Test-Path $ErrLog) { Get-Content $ErrLog -ErrorAction SilentlyContinue | Select-Object -Last 40 }
    Write-Host "-------------------"
    if (-not $proc.HasExited) { Stop-ProcessTree -ProcessId $proc.Id }
    exit 1
}

# Best-effort firewall allowance for LAN access.
try {
    & netsh.exe advfirewall firewall add rule name="ExamForge $VitePort" dir=in action=allow protocol=TCP localport=$VitePort 2>$null | Out-Null
} catch {}

$lanIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
    Select-Object -ExpandProperty IPAddress -Unique
if ($lanIps) {
    Write-Host "LAN URL(s):"
    foreach ($ip in $lanIps) {
        Write-Host "  http://${ip}:${VitePort}"
    }
    Write-Host ""
}

Write-Host "============================================================================" -ForegroundColor Green
Write-Host "ExamForge is now running!" -ForegroundColor Green
Write-Host "============================================================================" -ForegroundColor Green
Write-Host ""
Write-Host "Local URL: $ViteUrl"
Write-Host ""
Write-Host "Notes:"
Write-Host "- SQLite data persists in browser IndexedDB (per origin)"
Write-Host "- LAN access uses the Windows firewall rule above (admin may be needed)"
Write-Host ""
Write-Host "Press Ctrl+C to stop the server and exit this script."
Write-Host ""

Start-Process $ViteUrl

try {
    Wait-Process -Id $proc.Id
}
finally {
    if (-not $proc.HasExited) {
        Stop-ProcessTree -ProcessId $proc.Id
    }
    try {
        & netsh.exe advfirewall firewall delete rule name="ExamForge $VitePort" 2>$null | Out-Null
    } catch {}
}