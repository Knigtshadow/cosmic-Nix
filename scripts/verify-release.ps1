#Requires -Version 5.1
<#
.SYNOPSIS
    Smoke-checks a packaged Cosmic Nix release before it is handed out.

.DESCRIPTION
    Verifies, without opening the UI:

      1. the portable .exe exists;
      2. its Authenticode signature verifies (warning only - a self-signed
         certificate is expected to be untrusted elsewhere);
      3. the frozen backend bundled next to it starts and answers /api/health;
      4. the frozen backend serves the renderer entry point and its assets;
      5. the Electron-linked native engine addon is present.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\verify-release.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\verify-release.ps1 `
        -ReleaseExe "frontend\release\Cosmic Nix 1.0.0.exe" -Port 5093
#>
[CmdletBinding()]
param(
    [string]$ReleaseExe = '',
    [int]$Port = 5093,
    [int]$TimeoutSeconds = 90
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir

if (-not $ReleaseExe) {
    $candidate = Get-ChildItem (Join-Path $repoRoot 'frontend\release') -Filter '*.exe' -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if ($candidate) { $ReleaseExe = $candidate.FullName }
}

$failures = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]

function Write-Pass([string]$Message) {
    Write-Host "  [PASS] $Message" -ForegroundColor Green
}

function Write-Fail([string]$Message) {
    Write-Host "  [FAIL] $Message" -ForegroundColor Red
    $script:failures.Add($Message)
}

function Write-Warn([string]$Message) {
    Write-Host "  [WARN] $Message" -ForegroundColor Yellow
    $script:warnings.Add($Message)
}

Write-Host ''
Write-Host 'Cosmic Nix - release verification' -ForegroundColor Cyan
Write-Host '---------------------------------'

# ---------------------------------------------------------------- 1. artifact
Write-Host ''
Write-Host '1. Portable build'
if (-not $ReleaseExe -or -not (Test-Path $ReleaseExe)) {
    Write-Fail "No release executable found. Run: npm --prefix frontend run pack:exe"
} else {
    $exeItem = Get-Item $ReleaseExe
    Write-Pass ("{0} ({1:N1} MB)" -f $exeItem.Name, ($exeItem.Length / 1MB))
}

# --------------------------------------------------------------- 2. signature
Write-Host ''
Write-Host '2. Authenticode signature'
if ($ReleaseExe -and (Test-Path $ReleaseExe)) {
    $signature = Get-AuthenticodeSignature -FilePath $ReleaseExe
    switch ($signature.Status) {
        'Valid' {
            Write-Pass "Signature valid, signer: $($signature.SignerCertificate.Subject)"
        }
        'NotSigned' {
            Write-Warn 'Executable is not signed. Run: npm --prefix frontend run sign'
        }
        default {
            Write-Warn "Signature status: $($signature.Status) ($($signature.StatusMessage))"
        }
    }
}

# ------------------------------------------------------------- 3./4. backend
Write-Host ''
Write-Host '3. Frozen backend'

$frozenCandidates = @(
    (Join-Path $repoRoot 'backend\dist\cosmic_backend\cosmic_backend.exe'),
    (Join-Path $repoRoot 'backend\dist\cosmic_backend.exe')
)
$frozen = $frozenCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $frozen) {
    Write-Fail 'Frozen backend missing. Run: powershell -File scripts\freeze-backend.ps1'
} else {
    Write-Pass "Found $frozen"

    $dataRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("cosmic-verify-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path $dataRoot | Out-Null
    $env:SERVER_PORT = "$Port"
    $env:DEBUG = 'false'
    $env:COSMIC_ROOT = $dataRoot

    $process = Start-Process -FilePath $frozen -PassThru -WindowStyle Hidden
    $health = $null
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)

    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 400
        if ($process.HasExited) { break }
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
            break
        } catch {
            # keep polling
        }
    }

    if (-not $health) {
        Write-Fail "Backend did not answer /api/health on port $Port"
    } elseif ($health.service -ne 'cosmic-nix-backend') {
        Write-Fail "Unexpected /api/health payload: $($health | ConvertTo-Json -Compress)"
    } else {
        Write-Pass ("/api/health ok - status={0}, database={1}, ffmpeg={2}, version={3}" -f `
            $health.status, $health.database, $health.ffmpeg, $health.version)

        Write-Host ''
        Write-Host '4. Renderer served by the backend'

        foreach ($asset in @('/', '/vite/main.js', '/vite/main.css')) {
            try {
                $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port$asset" -UseBasicParsing -TimeoutSec 10
                if ($response.StatusCode -eq 200 -and $response.RawContentLength -gt 0) {
                    Write-Pass "$asset -> 200 ($($response.RawContentLength) bytes)"
                } else {
                    Write-Fail "$asset -> $($response.StatusCode) ($($response.RawContentLength) bytes)"
                }
            } catch {
                Write-Fail "$asset -> $($_.Exception.Message)"
            }
        }

        $seeded = Get-ChildItem $dataRoot -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name
        if ($seeded -contains 'projects.db') {
            Write-Pass "User data seeded in COSMIC_ROOT ($($seeded -join ', '))"
        } else {
            Write-Fail "projects.db was not created in $dataRoot"
        }
    }

    if (-not $process.HasExited) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    }
    Remove-Item $dataRoot -Recurse -Force -ErrorAction SilentlyContinue
}

# ---------------------------------------------------------------- 5. engine
Write-Host ''
Write-Host '5. Native engine addon'

$addons = @(
    (Join-Path $repoRoot 'backend\engine_cpp\build\Release-electron\cosmic_engine.node'),
    (Join-Path $repoRoot 'backend\engine_cpp\build\Release\cosmic_engine.node')
)
$electronAddon = $addons[0]

if (Test-Path $electronAddon) {
    Write-Pass "Electron addon present ($([math]::Round((Get-Item $electronAddon).Length / 1MB, 2)) MB)"
} else {
    Write-Warn 'No Release-electron addon; the app will use the JS fallback engine. Run: npm --prefix frontend run engine:build'
}

# ------------------------------------------------------------------ summary
Write-Host ''
Write-Host '---------------------------------'
if ($failures.Count -eq 0) {
    Write-Host "Release verification PASSED ($($warnings.Count) warning(s))." -ForegroundColor Green
    exit 0
}

Write-Host "Release verification FAILED ($($failures.Count) failure(s))." -ForegroundColor Red
foreach ($failure in $failures) {
    Write-Host "  - $failure" -ForegroundColor Red
}
exit 1
