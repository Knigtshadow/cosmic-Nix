# Cosmic Nix - idempotent local AI/compute stack launcher.
#
# Brings up (or reuses) the two long-running services on the *venv* interpreter,
# which is the only one equipped with CUDA PyTorch + pyzmq + onnxruntime-gpu:
#   * ZeroMQ AI daemon   -> tcp://127.0.0.1:5555
#   * Flask backend API  -> http://127.0.0.1:5000
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File backend\scripts\start_stack.ps1
#   ... -Restart     # kill existing Cosmic server/daemon processes first
#
# Safe to run repeatedly: a service whose port is already listening is left alone.

param([switch]$Restart)

$ErrorActionPreference = 'Stop'
# Disable Flask's stat-reloader: under a Windows venv launcher the reloader child
# is spawned via sys.executable (the BASE interpreter) and loses venv site-packages
# (CUDA torch / pyzmq), which made the engine rows flap between ready and missing.
$env:DEBUG = 'false'
$env:PYTHONUNBUFFERED = '1'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # repo root
$backend = Join-Path $root 'backend'
$venvPy = Join-Path $backend 'venv\Scripts\python.exe'
$logDir = Join-Path $backend 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

if (-not (Test-Path $venvPy)) {
    throw "venv interpreter not found at $venvPy. Create it and install backend + ai_daemon requirements (CUDA torch wheel)."
}

function Test-Port([int]$Port) {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Stop-CosmicStack {
    Get-CimInstance Win32_Process |
        Where-Object {
            $_.CommandLine -match 'Cosmic_Nix\\backend\\server\.py' -or
            $_.CommandLine -match 'Cosmic_Nix\\backend\\ai_daemon\\cosmic_ai_daemon\.py'
        } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2
}

if ($Restart) { Stop-CosmicStack }

# --- AI daemon (:5555) ---
if (Test-Port 5555) {
    Write-Host "[stack] AI daemon already listening on :5555 - reusing."
} else {
    $d = Start-Process -FilePath $venvPy `
        -ArgumentList @("`"$(Join-Path $backend 'ai_daemon\cosmic_ai_daemon.py')`"") `
        -WorkingDirectory (Join-Path $backend 'ai_daemon') `
        -RedirectStandardOutput (Join-Path $logDir 'ai_daemon.out.log') `
        -RedirectStandardError  (Join-Path $logDir 'ai_daemon.err.log') `
        -WindowStyle Hidden -PassThru
    Write-Host "[stack] started AI daemon PID=$($d.Id) (logs: backend\logs\ai_daemon.*.log)"
}

# --- Flask backend (:5000) ---
if (Test-Port 5000) {
    Write-Host "[stack] backend already listening on :5000 - reusing."
} else {
    $s = Start-Process -FilePath $venvPy `
        -ArgumentList @("`"$(Join-Path $backend 'server.py')`"") `
        -WorkingDirectory $backend `
        -RedirectStandardOutput (Join-Path $logDir 'server.out.log') `
        -RedirectStandardError  (Join-Path $logDir 'server.err.log') `
        -WindowStyle Hidden -PassThru
    Write-Host "[stack] started backend PID=$($s.Id) (logs: backend\logs\server.*.log)"
}

# --- Wait for readiness ---
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
    if ((Test-Port 5555) -and (Test-Port 5000)) { break }
    Start-Sleep -Seconds 2
}

Write-Host "[stack] ports:"
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in 5000, 5555 } |
    Select-Object LocalPort, OwningProcess | Format-Table | Out-String | Write-Host

try {
    $audit = Invoke-RestMethod 'http://127.0.0.1:5000/api/system/engines-audit' -TimeoutSec 30
    $audit.engines |
        Where-Object { $_.id -in 'ai_daemon_zmq', 'cpp_napi_addon', 'cuda_sdk_torch', 'onnx_ml_engine' } |
        Select-Object id, status, detail | Format-Table -AutoSize | Out-String | Write-Host
} catch {
    Write-Warning "[stack] could not query engines-audit: $($_.Exception.Message)"
}
