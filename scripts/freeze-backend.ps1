<#
.SYNOPSIS
    Builds a self-contained Windows backend executable for Cosmic Nix.

.DESCRIPTION
    Runs PyInstaller against backend/server.py and produces:

        backend/dist/cosmic_backend/cosmic_backend.exe   (default, onedir)

    The frozen backend embeds the Flask app, the system1..system25 modules and
    the built `static/` bundle, so Electron can ship it without requiring a
    Python install on the user's machine.

    Onedir is the default because it starts in ~1s; use -OneFile for a single
    portable binary at the cost of a slower cold start.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\freeze-backend.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\freeze-backend.ps1 -OneFile
#>
[CmdletBinding()]
param(
    [switch]$OneFile,
    [switch]$SkipInstall,
    [switch]$InstallRequirements,
    [string]$Python = ''
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot  = Split-Path -Parent $scriptDir
$backendDir = Join-Path $repoRoot 'backend'
$venvPython = Join-Path $backendDir 'venv\Scripts\python.exe'

if (-not $Python) {
    if (Test-Path $venvPython) { $Python = $venvPython }
    else { $Python = 'python' }
}

Write-Host "==> Backend root : $backendDir"
Write-Host "==> Python       : $Python"

if (-not (Test-Path (Join-Path $backendDir 'server.py'))) {
    throw "backend/server.py not found - run this from the Cosmic Nix repository."
}

# ---- Ensure PyInstaller and runtime deps --------------------------------
# Requirements are NOT reinstalled by default: backend/venv is the AI daemon venv
# (torch/opencv/zmq) and a stray `pip install -r` can pull a different numpy and
# break the very runtime we are freezing. Use -InstallRequirements to force it.
if (-not $SkipInstall) {
    Write-Host '==> Ensuring PyInstaller is installed'
    & $Python -m pip install --disable-pip-version-check --quiet --upgrade pyinstaller
    if ($LASTEXITCODE -ne 0) { throw 'pip install pyinstaller failed' }

    if ($InstallRequirements) {
        Write-Host '==> Installing backend/requirements.txt (explicitly requested)'
        & $Python -m pip install --disable-pip-version-check --quiet -r (Join-Path $backendDir 'requirements.txt')
        if ($LASTEXITCODE -ne 0) { throw 'pip install -r requirements.txt failed' }
    }
}

& $Python -c "import PyInstaller, flask, numpy" 2>$null
if ($LASTEXITCODE -ne 0) {
    throw 'The chosen Python cannot import PyInstaller/flask/numpy.'
}

# ---- Assemble PyInstaller arguments ------------------------------------
$distDir = Join-Path $backendDir 'dist'
$buildDir = Join-Path $backendDir 'build\pyinstaller'
$mode = if ($OneFile) { '--onefile' } else { '--onedir' }

$args = @(
    '--noconfirm',
    '--clean',
    $mode,
    '--name', 'cosmic_backend',
    '--distpath', $distDir,
    '--workpath', $buildDir,
    '--specpath', $buildDir,
    '--paths', $backendDir,
    '--console',
    '--exclude-module', 'torch',
    '--exclude-module', 'torchvision',
    '--exclude-module', 'matplotlib',
    '--exclude-module', 'PyQt5',
    '--exclude-module', 'tkinter'
)

# Data files: read-only assets the Flask app serves or reads at runtime.
$dataDirs = @(
    @{ Source = 'static';     Target = 'static' },
    @{ Source = 'templates';  Target = 'templates' }
)

$optionalDataDirs = @(
    @{ Source = 'models';           Target = 'models' },
    @{ Source = 'ai_daemon\client.py'; Target = 'ai_daemon' },
    @{ Source = 'custom_presets';   Target = 'custom_presets' },
    @{ Source = 'custom_templates'; Target = 'custom_templates' },
    @{ Source = 'effect_presets';   Target = 'effect_presets' }
)

foreach ($entry in $dataDirs) {
    $sourcePath = Join-Path $backendDir $entry.Source
    if (Test-Path $sourcePath) {
        $args += @('--add-data', "$sourcePath;$($entry.Target)")
    }
}

foreach ($entry in $optionalDataDirs) {
    $sourcePath = Join-Path $backendDir $entry.Source
    if (Test-Path $sourcePath) {
        $args += @('--add-data', "$sourcePath;$($entry.Target)")
    }
}

$bundledDb = Join-Path $backendDir 'projects.db'
if (Test-Path $bundledDb) {
    $args += @('--add-data', "$bundledDb;.")
}

# server.py imports system5..system25 lazily inside route handlers, so
# PyInstaller cannot discover them by following imports.
$hiddenImports = @(
    'system1_project_mgr', 'system2_media_import', 'system3_timeline',
    'system4_compositor', 'system5_effects_vfx', 'system6_color_grading',
    'system7_audio_mixer', 'system8_transitions', 'system9_text_graphics',
    'system10_graph_editor', 'system11_render', 'system12_playback',
    'system13_ui_config', 'system14_project_format', 'system15_performance',
    'system16_testing', 'system17_speech', 'system18_gpu_acceleration',
    'system19_effect_presets', 'system20_project_templates',
    'system21_knowledge_graph', 'system22_pattern_recognition',
    'system23_trend_analysis', 'system24_suggestion_engine',
    'system25_self_improvement',
    'ae_integration', 'ae_render_pipeline', 'ae_job_store', 'ae_plugin_scanner',
    'ai_agent_router', 'nous_portal_bridge', 'ml_engine', 'effects_engine',
    'render_engine', 'database', 'config'
)

foreach ($module in $hiddenImports) {
    if (Test-Path (Join-Path $backendDir "$module.py")) {
        $args += @('--hidden-import', $module)
    }
}

foreach ($pkg in @('httpx', 'PIL', 'psutil', 'cv2', 'zmq', 'waitress')) {
    $args += @('--hidden-import', $pkg)
}

$args += (Join-Path $backendDir 'server.py')

Write-Host '==> Running PyInstaller (this can take a few minutes)'
& $Python -m PyInstaller @args
if ($LASTEXITCODE -ne 0) { throw 'PyInstaller build failed' }

$expectedExe = if ($OneFile) {
    Join-Path $distDir 'cosmic_backend.exe'
} else {
    Join-Path $distDir 'cosmic_backend\cosmic_backend.exe'
}

if (-not (Test-Path $expectedExe)) {
    throw "Expected artifact not found: $expectedExe"
}

$sizeMb = [math]::Round((Get-Item $expectedExe).Length / 1MB, 1)
Write-Host ''
Write-Host "==> Frozen backend: $expectedExe ($sizeMb MB)" -ForegroundColor Green
Write-Host '    Electron discovers this automatically (see resolveBackendLaunch in main.cjs).'
Write-Host '    Sign it with: npm --prefix frontend run sign'
exit 0
