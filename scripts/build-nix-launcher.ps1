# build-nix-launcher.ps1
# Rebuilds E:\Nix\Nix.exe from NixLauncher.cs + NixTray.cs with the .NET
# Framework C# compiler, backing up the current launcher first.
#
# Close Nix (tray icon > Exit Nix) before running.

param(
    [string]$NixRoot = 'E:\Nix',
    [switch]$NoBackup,
    [switch]$NoSign
)

$ErrorActionPreference = 'Stop'

$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$launcher = Join-Path $NixRoot 'src\NixLauncher.cs'
$tray = Join-Path $NixRoot 'src\NixTray.cs'
$icon = Join-Path $NixRoot 'assets\nix.ico'
$output = Join-Path $NixRoot 'Nix.exe'

foreach ($path in @($csc, $launcher, $tray)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Missing build input: $path"
    }
}

$running = Get-Process -Name 'Nix' -ErrorAction SilentlyContinue
if ($running) {
    throw "Nix is running. Choose Exit Nix from the tray icon, then run this script again."
}

$temp = Join-Path $env:TEMP 'NixLauncher.build.exe'
if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }

$refs = @(
    '/r:System.dll',
    '/r:System.Core.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.Xml.dll',
    '/r:System.Net.Http.dll'
)

$cscArgs = @(
    '/nologo',
    '/target:winexe',
    "/out:$temp",
    "/win32icon:$icon"
) + $refs + @($launcher, $tray)

& $csc @cscArgs
if ($LASTEXITCODE -ne 0) {
    throw "csc failed with exit code $LASTEXITCODE"
}

if (-not $NoBackup -and (Test-Path -LiteralPath $output)) {
    $backup = "$output.bak-" + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Copy-Item -LiteralPath $output -Destination $backup -Force
    Write-Host "Backup: $backup"
}

Copy-Item -LiteralPath $temp -Destination $output -Force
Write-Host "Built: $output"

if (-not $NoSign) {
    $pfx = Join-Path $NixRoot 'certs\.private\nix-codesign.pfx'
    $passwordFile = Join-Path $NixRoot 'certs\.private\pfx-password.txt'
    if ((Test-Path -LiteralPath $pfx) -and (Test-Path -LiteralPath $passwordFile)) {
        try {
            $password = (Get-Content -LiteralPath $passwordFile -Raw).Trim()
            $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2(
                $pfx,
                $password,
                [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::Exportable)
            Set-AuthenticodeSignature -FilePath $output -Certificate $cert -HashAlgorithm SHA256 | Out-Null
            Write-Host "Signed: $pfx"
        }
        catch {
            Write-Warning "Signing skipped: $($_.Exception.Message)"
        }
    }
}

Get-Item -LiteralPath $output | Select-Object Length, LastWriteTime | Format-List
