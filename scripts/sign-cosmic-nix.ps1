<#
.SYNOPSIS
    Signs Cosmic Nix Windows binaries with a local "Cosmic Nix" code-signing
    certificate.

.DESCRIPTION
    Creates (once) a self-signed Authenticode certificate whose subject is
    "CN=Cosmic Nix", installs it into CurrentUser\My, exports a PFX for
    reproducible builds, trusts it on THIS machine (CurrentUser\Root +
    CurrentUser\TrustedPublisher), and signs every target PE file with SHA-256.

    Important: a self-signed certificate removes "Unknown publisher" only on
    machines that trust it. On a fresh PC it still shows "Unknown publisher"
    until the .cer/.pfx is trusted there. Public distribution needs an OV/EV
    certificate or Azure Trusted Signing.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\sign-cosmic-nix.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\sign-cosmic-nix.ps1 `
        -Path "frontend\release\Cosmic Nix 1.0.0.exe" -Verbose

.NOTES
    Certificates and passwords live in scripts/.signing/ and are git-ignored.
#>
[CmdletBinding()]
param(
    [string[]]$Path = @(),

    [string]$Subject = 'CN=Cosmic Nix, O=Cosmic Nix Studio, OU=Creative Studio, C=US',

    [string]$TimestampServer = 'http://timestamp.digicert.com',

    [switch]$ForceNewCertificate,

    [switch]$SkipTrust
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot  = Split-Path -Parent $scriptDir
$signDir   = Join-Path $scriptDir '.signing'

New-Item -ItemType Directory -Force -Path $signDir | Out-Null

$pfxPath     = Join-Path $signDir 'cosmic-nix-codesign.pfx'
$passwordPath = Join-Path $signDir 'pfx-password.txt'
$cerPath     = Join-Path $signDir 'cosmic-nix-codesign.cer'

function Write-Step([string]$Message) {
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Get-OrCreateCertificate {
    $existing = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue |
        Where-Object { $_.Subject -eq $Subject -and $_.HasPrivateKey } |
        Sort-Object NotAfter -Descending |
        Select-Object -First 1

    if ($ForceNewCertificate -and $existing) {
        Write-Step "Removing existing certificate $($existing.Thumbprint)"
        Remove-Item -Path "Cert:\CurrentUser\My\$($existing.Thumbprint)" -Force
        $existing = $null
    }

    if ($existing) {
        Write-Step "Using existing certificate $($existing.Thumbprint) (expires $($existing.NotAfter.ToString('yyyy-MM-dd')))"
        return $existing
    }

    Write-Step "Creating self-signed code-signing certificate for '$Subject'"
    return New-SelfSignedCertificate `
        -Type CodeSigningCert `
        -Subject $Subject `
        -FriendlyName 'Cosmic Nix Code Signing' `
        -CertStoreLocation 'Cert:\CurrentUser\My' `
        -KeyExportPolicy Exportable `
        -KeyUsage DigitalSignature `
        -KeyLength 3072 `
        -HashAlgorithm SHA256 `
        -NotAfter (Get-Date).AddYears(5)
}

function Export-ReproduciblePfx($Certificate) {
    if (-not (Test-Path $passwordPath)) {
        $bytes = New-Object byte[] 32
        [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        [Convert]::ToBase64String($bytes) | Set-Content -Path $passwordPath -NoNewline -Encoding ascii
        Write-Step "Generated PFX password at $passwordPath"
    }

    $plain = Get-Content -Path $passwordPath -Raw
    $secure = ConvertTo-SecureString -String $plain -AsPlainText -Force

    Export-PfxCertificate -Cert $Certificate -FilePath $pfxPath -Password $secure -Force | Out-Null
    Export-Certificate  -Cert $Certificate -FilePath $cerPath -Force | Out-Null
    Write-Step "Exported PFX -> $pfxPath"
    Write-Step "Exported CER -> $cerPath"
}

function Install-TrustedCertificate($Certificate) {
    if ($SkipTrust) {
        Write-Host "    (trust installation skipped)" -ForegroundColor DarkYellow
        return
    }

    foreach ($storeName in @('Root', 'TrustedPublisher')) {
        $storePath = "Cert:\CurrentUser\$storeName"
        $already = Get-ChildItem $storePath -ErrorAction SilentlyContinue |
            Where-Object { $_.Thumbprint -eq $Certificate.Thumbprint }

        if ($already) {
            Write-Step "Certificate already trusted in CurrentUser\$storeName"
            continue
        }

        Write-Step "Trusting certificate in CurrentUser\$storeName"
        Import-Certificate -FilePath $cerPath -CertStoreLocation $storePath | Out-Null
    }
}

function Resolve-DefaultTargets {
    $targets = @()

    $releaseDir = Join-Path $repoRoot 'frontend\release'
    if (Test-Path $releaseDir) {
        $targets += Get-ChildItem -Path $releaseDir -Filter '*.exe' -File -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty FullName
        $unpacked = Join-Path $releaseDir 'win-unpacked'
        if (Test-Path $unpacked) {
            $targets += Get-ChildItem -Path $unpacked -Filter '*.exe' -File -ErrorAction SilentlyContinue |
                Select-Object -ExpandProperty FullName
            $targets += Get-ChildItem -Path $unpacked -Filter '*.dll' -File -ErrorAction SilentlyContinue |
                Select-Object -ExpandProperty FullName
        }
    }

    $frozenBackends = @(
        (Join-Path $repoRoot 'backend\dist\cosmic_backend.exe'),
        (Join-Path $repoRoot 'backend\dist\cosmic_backend\cosmic_backend.exe')
    )
    foreach ($frozenBackend in $frozenBackends) {
        if (Test-Path $frozenBackend) { $targets += $frozenBackend }
    }

    return $targets | Sort-Object -Unique
}

function Sign-Target([string]$FilePath, $Certificate) {
    if (-not (Test-Path $FilePath)) {
        Write-Warning "Skip (missing): $FilePath"
        return $false
    }

    Write-Step "Signing $FilePath"

    $signature = $null
    try {
        $signature = Set-AuthenticodeSignature `
            -FilePath $FilePath `
            -Certificate $Certificate `
            -HashAlgorithm SHA256 `
            -TimestampServer $TimestampServer
    }
    catch {
        Write-Warning "Timestamping failed ($($_.Exception.Message)); signing without a timestamp."
        $signature = Set-AuthenticodeSignature `
            -FilePath $FilePath `
            -Certificate $Certificate `
            -HashAlgorithm SHA256
    }

    $verify = Get-AuthenticodeSignature -FilePath $FilePath
    $status = $verify.Status

    if ($status -eq 'Valid') {
        Write-Host "    Signature valid: $FilePath" -ForegroundColor Green
        Write-Host "    Signer: $($verify.SignerCertificate.Subject)"
        return $true
    }

    Write-Warning "    Signature status: $status ($($verify.StatusMessage))"
    return $false
}

# ---------------------------------------------------------------------------

$certificate = Get-OrCreateCertificate
Export-ReproduciblePfx $certificate
Install-TrustedCertificate $certificate

$targets = @()
if ($Path.Count -gt 0) {
    foreach ($item in $Path) {
        if (Test-Path $item -PathType Container) {
            $targets += Get-ChildItem -Path $item -Recurse -Include '*.exe', '*.dll' -File |
                Select-Object -ExpandProperty FullName
        }
        elseif (Test-Path $item) {
            $targets += (Resolve-Path $item).Path
        }
        else {
            Write-Warning "Target not found: $item"
        }
    }
}
else {
    $targets = Resolve-DefaultTargets
}

if ($targets.Count -eq 0) {
    Write-Warning "No signable targets found. Build first: npm --prefix frontend run pack:exe"
    exit 1
}

$failures = @()
foreach ($target in $targets) {
    if (-not (Sign-Target -FilePath $target -Certificate $certificate)) {
        $failures += $target
    }
}

Write-Host ""
Write-Host "Signed $($targets.Count - $failures.Count)/$($targets.Count) file(s)." -ForegroundColor Cyan
Write-Host "Certificate thumbprint : $($certificate.Thumbprint)"
Write-Host "Certificate subject    : $($certificate.Subject)"
Write-Host "Certificate expires    : $($certificate.NotAfter.ToString('yyyy-MM-dd'))"
Write-Host "PFX                    : $pfxPath"
Write-Host "PFX password           : $passwordPath"
Write-Host ""
Write-Host "Note: a self-signed certificate is trusted on THIS machine only." -ForegroundColor Yellow
Write-Host "      For other PCs, install scripts/.signing/cosmic-nix-codesign.cer into" -ForegroundColor Yellow
Write-Host "      'Trusted Root Certification Authorities' + 'Trusted Publishers'." -ForegroundColor Yellow
Write-Host "      For public distribution use an OV/EV certificate or Azure Trusted Signing." -ForegroundColor Yellow

if ($failures.Count -gt 0) {
    Write-Error "Some files could not be signed: $($failures -join ', ')"
    exit 2
}

exit 0
