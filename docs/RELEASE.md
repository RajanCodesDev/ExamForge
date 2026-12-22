# ExamForge 1.2.0 release

Release date: 2026-12-05. Version: `1.2.0`. Storage schema: `3`. Import schema:
`schemaVersion: "1.0"`.

This release adds bring-your-own-key AI test generation and mid-exam pause/resume. The only
new network request in 1.2.0 is an explicit generation call to the provider you configure.
Later 1.2.x builds add hosted PWA deployment, cloud-synced profile snapshots, and username
test discovery; see [`README.md`](../README.md) for the current app. The previous verified
release is [`v1.1.0`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.1.0).

## Assets

All paths are relative to the repository root / release assets:

| Platform | Artifact | SHA-256 |
|---|---|---|
| Windows | `ExamForge-1.2.0-Setup.exe` | `535A746811F12E2BB7B208E05BD3BB0EF42859C22936DF036B45C759FA537A9B` |
| Linux | `ExamForge-1.2.0.AppImage` | `1E97E9E0E4C18CE6AAF03BC29A5915E186564D5480FE16CB44E28D71EE836A3E` |
| Linux | `ExamForge-1.2.0.deb` | `F10C66B0A92C800E9A39C3EBD07AA6AC9CC9F2FED075AD5F8B2FD6FCF6E47F39` |
| Android | `ExamForge-1.2.0-release.apk` | `E2683578F44AF7D2C46D4B1D1B0A45DB48C604E3E718686BE17F0BF5DBD9040B` |
| Android | `ExamForge-1.2.0-release.aab` | `1668C0C857418BE9175FF6B99DB91BED5E943304C31480D316576A85352F2CD3` |
| PWA | `ExamForge-1.2.0-PWA.zip` | `3BC858E7074EE50EE6EC82537DCFF1FC3CE02B9F05245AEC6144B3596C52CED7` |

The complete manifest is `SHA256SUMS-1.2.0.txt`.

## Highlights

- **Bring-your-own-key AI generation** for any OpenAI-compatible chat-completions provider.
  Four modes: brand-new exam, weak-area practice from graded history, unit test
  (subject + chapter), and subject test. Generated papers are validated against the import
  schema, previewed, and imported as immutable version-1 library entries.
- **Hardened AI boundary**: fixed system prompt with `<request>` delimiters and escaped learner
  data, strict JSON contract, app-owned IDs/marks/scoring, duplicate/malformed-question removal,
  HTTPS-only provider URLs (loopback HTTP allowed), no redirects, 120-second timeout, 2 MB
  response cap.
- **Key storage**: Electron encrypts the key with OS `safeStorage` and performs requests in the
  main process; web and Android keep it in device-local storage. Keys never enter SQLite,
  exports, or backups.
- **Mid-exam pause/resume** (schema v3): pausing flushes the pending save, freezes the attempt,
  hides questions, and excludes paused time from results; resuming shifts the deadline forward
  and continues on the same question.
- **Platform updates**: production CSP allows HTTPS/loopback connections for the opt-in
  generator, Android declares `INTERNET` and enables `CapacitorHttp`.

## Verification

| Gate | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test -- --run` | 20 files / 146 tests pass |
| `npm run test:e2e` | 14 Chromium tests pass, including a mocked-provider AI journey |
| `npm run build:web` | Pass |
| `npm run build:desktop` | Pass |
| `npm run package:win` | Pass; NSIS installer generated |
| Windows packaged smoke test | Pass; 12 checks |
| Linux `electron-builder --linux AppImage deb` (WSL2) | Pass; both artifacts generated |
| Android `assembleRelease bundleRelease` | Pass; APK v2 signature and AAB JAR signature verified |
| Android debug `assembleDebug` | Pass |

## Installation

### Windows

Run `ExamForge-1.2.0-Setup.exe`. The build is not code-signed, so SmartScreen may warn; verify
the checksum before running it.

### Android

Install `ExamForge-1.2.0-release.apk`. It is signed with the local ExamForge release keystore and
verified with APK Signature Scheme v2; `versionCode` 3, `versionName` 1.2.0. The AAB is the
Play-upload format. The app now requests `INTERNET` solely for opt-in AI generation.

### Linux

Run the AppImage (`chmod +x` first) or install the `.deb` with `sudo dpkg -i`. AppImage may
require FUSE 2 or `--appimage-extract-and-run`.

### PWA

Extract `ExamForge-1.2.0-PWA.zip`, or deploy `dist/` over HTTPS (or localhost). Browser builds
need the AI provider to allow CORS requests.

## Known limitations

- AI-generated questions can be factually wrong; structure is validated, correctness is not.
  Review every paper before use.
- A real third-party provider smoke run on each platform is manual; E2E uses a mocked provider.
- Browser/Android key storage is device-local rather than OS-keyring-backed; use scoped,
  revocable keys on shared devices. Linux Electron without a system keyring refuses to save a
  key rather than store it unencrypted.
- Pausing derives from the persisted deadline, so changing the device clock can extend or
  shorten a paused attempt's remaining time (paused seconds are still excluded from results).
- Fresh-install/cross-install Android backup portability is not yet verified.
- Interactive Linux UI testing, Windows/macOS code signing, Play publishing, and the full
  WCAG 2.2 AA audit remain follow-ups.
- Local files are not encrypted at rest; rely on OS full-disk encryption.
