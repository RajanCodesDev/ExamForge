# Building and packaging ExamForge

This guide records the commands and toolchains that produced the verified 1.2.2 local
artifacts and the last verified 1.2.0 Linux packages. All commands run from the repository
root. Install dependencies once with `npm ci`.

## Prerequisites

| Target | Required |
|---|---|
| Web/PWA, Windows, Linux | Node.js 24+, npm 11+ |
| Windows installer | Windows 10/11 x64 |
| Linux packages | Linux x64 (verified in WSL2 Kali); `build-essential` for the `better-sqlite3` fallback build |
| Android | JDK 21, Android SDK platform 37, build-tools 36, Gradle 9.8.2 |
| End-to-end tests | Playwright Chromium (`npx playwright install chromium`) |

`better-sqlite3` 13 ships N-API prebuilds for Node, Electron, and the supported architectures.
`electron-builder.yml` keeps `npmRebuild: false`; do not enable a source rebuild unless the
prebuild for a target is genuinely missing. Android uses the same sql.js WASM + IndexedDB
engine as the web build, so it no longer bundles a native SQLite plugin.

## Web and PWA

```bash
npm run build:web        # production PWA in dist/, root base, manifest + Workbox
npm run preview          # serve dist/ on http://localhost:4173
```

PWA installation, service workers, and Web Crypto require a secure context (`https://` or
`localhost`). The LAN scripts (`dev:lan`, `preview:lan`) use plain HTTP and are development
aids only; they deliberately fall back to `@noble/hashes` for PBKDF2 and SHA-256.

Deployment requirements:

- Serve `dist/` over HTTPS.
- Send `Content-Security-Policy: frame-ancestors 'none'` (and optionally
  `X-Frame-Options: DENY`) as an HTTP header; a meta tag cannot enforce frame ancestors.
- Do not cache `sw.js`, `manifest.webmanifest`, or `index.html` aggressively; Workbox
  fingerprints the precached assets.
- Keep each origin's IndexedDB data intact. The app stores its SQLite working copy there;
  signed-in profiles also upload snapshots to the embedded cloud backend for cross-device
  restore and username test discovery.

Verified smoke test (build and preview first):

```bash
npm run build:web
npm run preview -- --host 127.0.0.1 --port 4179
node scripts/smoke-pwa.mjs
```

The script uses a disposable browser context and checks installability, manifest icons,
service-worker control, second-tab shared session handling, import, answer persistence,
offline reload, auto-update reload, submission, and result persistence. Point it at another
origin with `EXAMFORGE_PWA_URL=https://...`.

## End-to-end and performance

```bash
npm run test:e2e    # builds the PWA, starts 127.0.0.1:4173, runs 14 Chromium tests
npm run perf:large  # 100/500/1,000-question service-layer harness
```

`playwright.config.ts` uses isolated contexts, two workers, and retains traces/screenshots
only on failure. Set `E2E_BASE_URL` to test an already-running production deployment. The
performance harness writes `test-results/perf-large-tests.json`. Test coverage and measured
timings are in [`TESTING.md`](TESTING.md).

## Windows desktop

```bash
npm run package:win
```

Artifact: `release/ExamForge-1.2.2-Setup.exe` (NSIS, per-user, selectable install directory)
plus `release/win-unpacked/`.

Packaged smoke test:

```powershell
$env:EXAMFORGE_USER_DATA = "$env:TEMP\examforge-smoke-$PID"
node scripts/smoke-electron.mjs
```

The script launches the packaged executable, checks renderer isolation
(`nodeIntegration=false`, `contextIsolation=true`, `sandbox=true`, `webSecurity=true`),
resizes the window without losing the app, registers an account, imports a versioned
test, starts and submits an attempt, verifies the isolated SQLite database, restarts the app,
and confirms session/attempt restoration.
The installer was also installed, reinstalled over itself, smoke-tested, and uninstalled;
the isolated user database survived uninstall as intended.

## Linux desktop

Build on Linux; WSL2 is a Linux kernel and produced the verified artifacts. Do not claim
Windows-built Linux packages.

```bash
sudo apt-get install -y build-essential   # only if the better-sqlite3 prebuild is missing
npm ci
node node_modules/electron/install.js     # if npm blocked the Electron postinstall
npm run package:linux
```

Running with the current package version produces `release/ExamForge-1.2.2.AppImage` and
`release/ExamForge-1.2.2.deb`. The verified Linux artifacts are from 1.2.0
(`release/ExamForge-1.2.0.AppImage` and `release/ExamForge-1.2.0.deb`); 1.2.2 Linux packages
were not rebuilt for this release.

Checks used for 1.2.0:

```bash
dpkg-deb -f release/ExamForge-1.2.0.deb Package Version Maintainer Homepage
./release/linux-unpacked/examforge          # applies migrations, then opens the window
```

The `.deb` metadata uses the reserved `examforge.invalid` homepage/maintainer address as a
placeholder for local builds; replace both before a public distribution. The AppImage needs
FUSE 2 on the target, or run it with `--appimage-extract-and-run`. WSL2 without a desktop
session verified the packaged main process and 10-table schema creation; interactive window
testing still belongs on a real Linux desktop.

## Android

Configure the SDK path in `android/local.properties` (ignored by Git), then:

```bash
npm run cap:sync
```

`cap:sync` builds the native web bundle with `CAPACITOR=1`, copies it into the Android
project, and updates the Capacitor plugins. The Android WebView loads bundled assets and uses
the same sql.js + IndexedDB database engine as the PWA. `INTERNET` is declared for cloud
profile snapshots, username test discovery, and the opt-in AI generator; OS cloud backup stays
disabled and explicit exports use the system share sheet.

Debug build:

```bash
gradle -p android assembleDebug
```

Release signing is supplied through four environment variables; no keystore or password is
stored in the repository:

```bash
EXAMFORGE_KEYSTORE=/path/to/examforge-release.keystore
EXAMFORGE_KEYSTORE_PASSWORD=...
EXAMFORGE_KEY_ALIAS=examforge
EXAMFORGE_KEY_PASSWORD=...
gradle -p android assembleRelease bundleRelease
```

Artifacts:

- `android/app/build/outputs/apk/release/app-release.apk`
- `android/app/build/outputs/bundle/release/app-release.aab`

Verify the APK signature with `apksigner verify --print-certs`. The release build enables R8;
`android/app/proguard-rules.pro` contains the required `-dontwarn` rules for Google Tink's
compile-time annotations.

Device smoke test (emulator or USB device with the app installed):

```bash
node scripts/smoke-android.mjs
```

Set `EXAMFORGE_APK=/path/to/app-release.apk` to test the release build. The script drives the
real WebView over raw CDP and checks registration, import, the portable backup share sheet,
exam start, answer/index persistence, force-stop recovery, submission, result persistence,
and the IndexedDB database contents (debug build only). Release APKs are not debuggable, so
native inspection is skipped there; the debug run covers it. Cloud snapshots are uploaded by
the running app, so a test profile can also be verified through the `profile_backups` table.
