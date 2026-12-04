# install-nix-extensions.ps1
# Registers the Flex CEP bundles inside the Nix app (E:\Nix) and installs the
# Nix-side ScriptUI panels under Window > Extensions.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-nix-extensions.ps1
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-nix-extensions.ps1 -Refresh

param(
    [string]$NixRoot = 'E:\Nix',
    [string]$CepRoot = (Join-Path $env:APPDATA 'Adobe\CEP\extensions'),
    [switch]$Refresh
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $NixRoot)) {
    throw "Nix root not found: $NixRoot"
}
if (-not (Test-Path -LiteralPath $CepRoot)) {
    throw "CEP extensions folder not found: $CepRoot"
}

$extensionsRoot = Join-Path $NixRoot 'NixData\extensions'
$panelsRoot = Join-Path $NixRoot 'NixData\Scripts\ScriptUI Panels\Extensions'
New-Item -ItemType Directory -Force -Path $extensionsRoot | Out-Null
New-Item -ItemType Directory -Force -Path $panelsRoot | Out-Null

# Flex GUI Pro is the primary product; the other Flex bundles follow it.
$bundles = @(
    [ordered]@{ Id = 'com.flexguipro.ext';           Priority = 0 },
    [ordered]@{ Id = 'com.flexultimate.ext';         Priority = 1 },
    [ordered]@{ Id = 'in.captureflex.flexwheel';     Priority = 2 }
)

$entries = New-Object System.Collections.ArrayList

foreach ($bundle in $bundles) {
    $id = $bundle.Id
    $source = Join-Path $CepRoot $id
    $target = Join-Path $extensionsRoot $id
    $manifest = Join-Path $source 'CSXS\manifest.xml'

    if (-not (Test-Path -LiteralPath $source)) {
        Write-Warning "CEP bundle not found, skipping: $source"
        continue
    }
    if (-not (Test-Path -LiteralPath $manifest)) {
        Write-Warning "Manifest not found, skipping: $manifest"
        continue
    }

    $existing = Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
    if ($existing) {
        $linkType = $existing.LinkType
        if ($linkType -eq 'Junction' -or $linkType -eq 'SymbolicLink') {
            # Remove the link itself, never the target.
            & cmd.exe /c "rmdir `"$target`"" | Out-Null
        }
        elseif ($existing.PSIsContainer) {
            Write-Warning "A real folder already exists at $target; leaving it untouched."
            continue
        }
        else {
            Remove-Item -LiteralPath $target -Force
        }
    }

    New-Item -ItemType Junction -Path $target -Target $source | Out-Null

    $raw = Get-Content -LiteralPath $manifest -Raw
    [xml]$xml = $raw
    $root = $xml.DocumentElement
    $name = $root.GetAttribute('ExtensionBundleName')
    if ([string]::IsNullOrWhiteSpace($name)) { $name = $id }
    $version = $root.GetAttribute('ExtensionBundleVersion')
    $bundleId = $root.GetAttribute('ExtensionBundleId')
    if ([string]::IsNullOrWhiteSpace($bundleId)) { $bundleId = $id }

    $hosts = @(
        [regex]::Matches($raw, '<Host[^>]*Name="([^"]+)"') |
            ForEach-Object { $_.Groups[1].Value } |
            Select-Object -Unique
    )

    $entry = [ordered]@{
        id         = $bundleId
        name       = $name
        version    = $version
        kind       = 'cep'
        hosts      = $hosts
        primary    = ($id -eq 'com.flexguipro.ext')
        status     = 'installed'
        nixPath    = $target
        sourcePath = $source
        manifest   = $manifest
        priority   = $bundle.Priority
        addedAt    = (Get-Date).ToString('o')
    }
    [void]$entries.Add([pscustomobject]$entry)

    Write-Host ("Registered {0} {1} -> {2}" -f $name, $version, $target)
}

# Keep Flex GUI Pro first, then the remaining Flex bundles.
$sorted = $entries | Sort-Object priority, name

$registry = [ordered]@{
    schema     = 1
    product    = 'Nix Extensions'
    updatedAt  = (Get-Date).ToString('o')
    nixRoot    = $NixRoot
    cepRoot    = $CepRoot
    extensions = @($sorted)
}
$registryPath = Join-Path $extensionsRoot 'extensions.json'
$registry | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $registryPath -Encoding UTF8
Write-Host "Wrote $registryPath"

# Nix-side panels: Window > Extensions > <name>
$panelSource = Join-Path $PSScriptRoot 'nix-extensions'
if (Test-Path -LiteralPath $panelSource) {
    Get-ChildItem -LiteralPath $panelSource -Filter '*.jsx' | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $panelsRoot $_.Name) -Force
        Write-Host ("Installed panel: {0}" -f $_.Name)
    }
}
else {
    Write-Warning "Panel source folder not found: $panelSource"
}

$readme = @"
Nix Extensions
==============

Flex GUI Pro is the primary extension. Each Flex bundle below is a junction to
its real Adobe CEP folder, so updates in the CEP folder are seen here at once.

  com.flexguipro.ext        Flex GUI Pro
  com.flexultimate.ext      Flex ULTIMATE
  in.captureflex.flexwheel  Flex Wheel

Registry: extensions.json
Panels:   ..\Scripts\ScriptUI Panels\Extensions

Nix cannot execute a CEP panel in its own engine. The Extensions panel opens
the real panel in After Effects or Premiere Pro, where CEP runs. The Nix tray
icon also has an Extensions menu with the same actions.
"@
Set-Content -LiteralPath (Join-Path $extensionsRoot 'README.txt') -Value $readme -Encoding UTF8

Write-Host ''
Write-Host 'Nix extensions installed:'
$sorted | Select-Object name, version, hosts, nixPath | Format-Table -AutoSize | Out-String -Width 160 | Write-Host
Write-Host ("Panels: {0}" -f $panelsRoot)
