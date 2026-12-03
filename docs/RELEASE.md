# ExamForge 1.1.0 release

Release date: 2026-12-04. Version: `1.1.0`. Storage schema: `2`. Import schema:
`schemaVersion: "1.0"`.

This is a local-first multi-profile release with no backend, telemetry, or runtime network
dependency. The GitHub publication is intentionally held while the local artifacts are tested.
The previous verified release is [`v1.0.0`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0).

## Local test artifacts

All paths are relative to the repository root:

| Platform | Artifact | SHA-256 |
|---|---|---|
| Windows | `release/ExamForge-1.1.0-Setup.exe` | `9B039D89EE7C86557B9F30F837BCD2BD398405073B0439A583733B30CE05A241` |
| Android | `release/android/ExamForge-1.1.0-release.apk` | `966993EA89833383FF62D3875C1E45BB5FF254B8EC1B211C1120BD8E70BA81BE` |
| Android | `release/android/ExamForge-1.1.0-release.aab` | `10C27488C230DC66E40E5BBCA26ADEB2E6FC50A9BFB955114AD1EB8BA0C8E866` |
| PWA | `release/ExamForge-1.1.0-PWA.zip` | `64236540E3C5D202B5E593E62FB9695B6D4D737004F6D676EAE71E9A1BF43DE2` |

The complete local manifest is `release/SHA256SUMS-1.1.0.txt`. The first WSL2 Linux packaging
attempt was blocked by a missing Rolldown Linux optional binding in the shared Windows
`node_modules`; Linux artifacts remain pending a Linux-local dependency install.

## Highlights

- Passwordless local profiles with optional PINs and profile switching.
- Import, library, archive/restore, history, and test export for every local profile.
- Validated deterministic `examforge-result` `1.0` JSON exports.
- Help examples, copy buttons, and editor-populating sample actions.
- Automatic snapshots, retention metadata, staged Electron restore, browser restore, and
  Android logical JSON restore.

## Verification

| Gate | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test -- --run` | 16 files / 117 tests pass |
| `npm run test:e2e` | 12 Chromium tests pass |
| `npm run build:web` | Pass |
| `npm run package:win` | Pass; Windows NSIS installer generated |
| Packaged Windows smoke | Pass; 12 checks including isolation, resize, persistence, submission, and restart |
| Android `assembleRelease bundleRelease` | Pass; APK v2 signature verified |
| Android native smoke | 11 WebView/CDP checks pass |

## Installation

### Windows

Run `release/ExamForge-1.1.0-Setup.exe`. The build is not code-signed, so SmartScreen may warn;
verify the checksum before running it.

### Android

Install `release/android/ExamForge-1.1.0-release.apk`. The APK is signed with the local
ExamForge release keystore and verified with Android APK Signature Scheme v2. The AAB is the
Play-upload format and is not published to Google Play.

### PWA

Extract `release/ExamForge-1.1.0-PWA.zip`, or deploy the `dist/` directory over HTTPS (or
localhost). Preserve IndexedDB data and serve the application CSP headers documented in
`docs/BUILD.md`.

## Known limitations

- Fresh-install/cross-install backup portability is not yet verified.
- Linux AppImage/`.deb` local packaging is pending the WSL2 optional-dependency repair.
- Interactive Linux UI testing, Windows/macOS code signing, Play publishing, and the full
  WCAG 2.2 AA audit remain follow-ups.
- Android exports a logical JSON backup rather than a binary SQLite copy.
- Local files are not encrypted at rest; rely on OS full-disk encryption.
