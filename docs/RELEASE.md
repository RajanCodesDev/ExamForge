# ExamForge 1.1.0 release

Release date: 2026-12-04. Version: `1.1.0`. Storage schema: `2`. Import schema:
`schemaVersion: "1.0"`.

This is a local-first multi-profile release with no backend, telemetry, or runtime network
dependency. The previous verified release is [`v1.0.0`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0).

## Assets

All paths are relative to the repository root / release assets:

| Platform | Artifact | SHA-256 |
|---|---|---|
| Windows | `ExamForge-1.1.0-Setup.exe` | `2F61B8E24E88BFCD4375C0022F2552729963741FF8363FF7B6F852D9AB28CB96` |
| Linux | `ExamForge-1.1.0.AppImage` | `115A47B43942AA95240FEB64C6B20C049BFED162C39E88C3804E2EFA0958A5CE` |
| Linux | `ExamForge-1.1.0.deb` | `8E4AD67A397A93E4C0CE8630FD3B23EC3B048FBF2E1186058D7D670DD3B2CC91` |
| Android | `ExamForge-1.1.0-release.apk` | `46149431785D1998BEAAF45076F5952025D880453A8E92D76B0199189186AAF6` |
| Android | `ExamForge-1.1.0-release.aab` | `15995183B408DDA3AE2851909E1E76E2707A3A2A5112404B5491BBCF12E6240E` |
| PWA | `ExamForge-1.1.0-PWA.zip` | `576CC9F22B3131D690BAE43175BDF7A4DB05A0FE132ED661DFE5F10668C140FF` |

The complete manifest is `SHA256SUMS-1.1.0.txt`.

## Highlights

- Passwordless local profiles with optional PINs, profile switching, isolated attempts, and
  preserved legacy password-account login.
- Import, library, archive/restore, history, and test export for every local profile.
- Validated deterministic `examforge-result` `1.0` JSON exports.
- Help examples, copy buttons, and editor-populating sample actions.
- Automatic snapshots, retention metadata, staged Electron restore, browser restore, and
  Android logical JSON restore.

## Fix included in this release build

- Profile switching from the login screen now opens PIN unlock for PIN-protected profiles,
  switches passwordless profiles without a PIN in one tap, and routes legacy password
  accounts to password sign-in.

## Verification

| Gate | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test -- --run` | 16 files / 117 tests pass |
| `npm run test:e2e` | 12 Chromium tests pass |
| `npm run build:web` | Pass |
| `npm run package:win` | Pass; Windows NSIS installer generated |
| Android `assembleRelease bundleRelease` | Pass; APK v2 signature verified |
| Linux `package:linux` (WSL2) | Pass; AppImage/`.deb` generated |

## Installation

### Windows
Run `ExamForge-1.1.0-Setup.exe`. The build is not code-signed, so SmartScreen may warn;
verify the checksum before running it.

### Android
Install `ExamForge-1.1.0-release.apk`. The APK is signed with the local ExamForge release
keystore and verified with Android APK Signature Scheme v2. The AAB is the Play-upload format.

### Linux
Run the AppImage (`chmod +x` first) or install the `.deb` with `sudo dpkg -i`.
AppImage may require FUSE 2 or `--appimage-extract-and-run`.

### PWA
Extract `ExamForge-1.1.0-PWA.zip`, or deploy `dist/` over HTTPS (or localhost).

## Known limitations

- Fresh-install/cross-install backup portability is not yet verified.
- Interactive Linux UI testing, Windows/macOS code signing, Play publishing, and the full
  WCAG 2.2 AA audit remain follow-ups.
- Android exports a logical JSON backup rather than a binary SQLite copy.
- Local files are not encrypted at rest; rely on OS full-disk encryption.
