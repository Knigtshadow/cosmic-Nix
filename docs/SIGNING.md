# Code signing

Cosmic Nix ships signed Windows binaries. This document explains what the
built-in script does, what it signs, and the limits of the certificate it
creates.

## Quick use

```powershell
# Sign everything the packaging step produced (portable .exe, frozen backend,
# any unpacked .exe/.dll):
npm --prefix frontend run sign

# Explicit targets:
powershell -ExecutionPolicy Bypass -File scripts\sign-cosmic-nix.ps1 `
    -Path "frontend\release\Cosmic Nix 1.0.0.exe", "backend\dist\cosmic_backend\cosmic_backend.exe"

# Full pipeline (build renderer -> build addon -> freeze backend -> package -> sign):
npm --prefix frontend run release:win
```

## What the script creates

`scripts/sign-cosmic-nix.ps1` uses `New-SelfSignedCertificate`:

| Property | Value |
|---|---|
| Subject | `CN=Cosmic Nix, O=Cosmic Nix Studio, OU=Creative Studio, C=US` |
| Type / EKU | Code Signing (`1.3.6.1.5.5.7.3.3`) |
| Key | RSA 3072, SHA-256 |
| Validity | 5 years |
| Signature | Authenticode, SHA-256, RFC 3161 timestamp (`timestamp.digicert.com`) |

It is installed into `CurrentUser\My` and — unless `-SkipTrust` is passed —
added to `CurrentUser\Root` and `CurrentUser\TrustedPublisher`, so binaries
signed with it verify as **Valid** on this machine.

Reproducible material lives in `scripts/.signing/` (git-ignored):

- `cosmic-nix-codesign.pfx` — exportable private key
- `cosmic-nix-codesign.cer` — public certificate
- `pfx-password.txt` — generated 256-bit password

If the certificate already exists in `CurrentUser\My`, the script reuses it.
`-ForceNewCertificate` replaces it.

## What this does and does not fix

**On this machine:** the portable `.exe` shows `Cosmic Nix` as the publisher,
`Get-AuthenticodeSignature` returns `Valid`, and the file is not flagged as
unsigned.

**On a fresh machine:** a self-signed certificate is not trusted, so
SmartScreen may still show "Unknown publisher" and the signature status will
be `UnknownError` until the certificate is installed there:

```powershell
Import-Certificate -FilePath scripts\.signing\cosmic-nix-codesign.cer `\n    -CertStoreLocation Cert:\LocalMachine\Root
```

**For public distribution** you need chain-of-trust to a public CA:

1. Buy an OV or EV code-signing certificate (EV avoids most SmartScreen
   warnings immediately; OV builds reputation over time), or use
   **Azure Trusted Signing** / **SignPath**.
2. Import the PFX once:
   ```powershell
   Import-PfxCertificate -FilePath cosmic-nix-ov.pfx `
       -CertStoreLocation Cert:\CurrentUser\My `
       -Password (Read-Host -AsSecureString)
   ```
3. Re-run `scripts\sign-cosmic-nix.ps1`; it picks the newest code-signing
   certificate whose subject matches, so set `-Subject` to the CA-issued
   subject (for example `-Subject "CN=Cosmic Nix Studio LLC, O=Cosmic Nix Studio LLC, C=US"`).

Hardware tokens (YubiKey/EV dongles) cannot be used by
`Set-AuthenticodeSignature`; use `signtool.exe sign /sha1 <thumbprint>` from the
Windows SDK in that case, or sign in CI with the token service.

## Verifying a build

```powershell
Get-AuthenticodeSignature "frontend\release\Cosmic Nix 1.0.0.exe" |
    Format-List Status, StatusMessage, SignerCertificate
```

`Status` must be `Valid` and `SignerCertificate.Subject` must be the expected
publisher. A `NotSigned` status means the packaging step produced a new binary
after the last `npm run sign`.

## Notes

- Portable builds unpack to a temp directory at every launch, so the *outer*
  `.exe` is the file users double-click and the one that must be signed.
- `backend/dist/cosmic_backend/cosmic_backend.exe` is started from inside the
  signed app; signing it too keeps antivirus heuristics calmer.
- Never commit `scripts/.signing/`.
