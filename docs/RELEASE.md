# ExamForge 1.0.0 release

Release date: 2026-12-03. Version: `1.0.0`. Storage schema: `1`. Import schema:
`schemaVersion: "1.0"`.

This is a local-first, single-user release. It has no backend, telemetry, or runtime network
dependency. Artifacts are built and verified locally and published on GitHub Releases;
there is no remote CI or public signing service.

## Published release

- Release page: [`v1.0.0`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0)
- Tag: `v1.0.0` (annotated) at commit `ea03809`
- Assets: Windows installer, Linux AppImage/`.deb`, Android APK/AAB, and
  `SHA256SUMS-1.0.0.txt`
- The release body is generated from the local, ignored `release/RELEASE_NOTES-1.0.0.md`

## Artifacts

`release/` is ignored by Git, so binaries are not part of the repository history. The paths
below are on the delivery machine; the same files are attached to the GitHub release.

| Platform | Path | Size | SHA-256 |
|---|---|---:|---|
| Windows | `release/ExamForge-1.0.0-Setup.exe` | 133.5 MB | `005342930F8BE88CBCDB0B3FBE9BFCCA523B4E6B78690F51926AE555DB5F30ED` |
| Linux | `release/ExamForge-1.0.0.AppImage` | 141.7 MB | `242C78BF7FB0A213F2BF2056CFE84285F39C1D06CB93988093D12744B890E3AF` |
| Linux | `release/ExamForge-1.0.0.deb` | 114.7 MB | `97279C0A0D3D54285DEEC4D6D990CEC9B0BCDB599F02841291025E7FB1EF7A52` |
| Android | `release/android/ExamForge-1.0.0-release.apk` | 13.2 MB | `12C0A86B0D6156CF8C7E721E0F7835644C18C72EE1FB0647625BB346EF2767F5` |
| Android | `release/android/ExamForge-1.0.0-release.aab` | 10.3 MB | `B5F4F664722E016384083BF2F4D2BEC0BEF977B1DAB8581E1E7DBCCB5FE7DED3` |
| PWA | `dist/` (deploy this directory) | — | Build output is not pinned; rebuild with `npm run build:web` |

Also present: `release/win-unpacked/` (portable Windows build) and the Android debug APK used
for native inspection at `android/app/build/outputs/apk/debug/app-debug.apk`.

The application source is unchanged since the packaging milestone; Phase 8 added tests,
configuration, and documentation. Rebuild from the tagged commit following
[`BUILD.md`](BUILD.md) for a reproducible copy with the same toolchain.

## Install

### Windows

1. Run `ExamForge-1.0.0-Setup.exe`.
2. Choose a per-user install directory and finish the NSIS wizard.
3. The build is not code-signed, so SmartScreen may warn. Verify the SHA-256 above before
   choosing “More info → Run anyway”.
4. Reinstalling over the same installation preserves the database; uninstalling removes the
   app but intentionally leaves the user database in place.

### Linux

AppImage:

```bash
chmod +x ExamForge-1.0.0.AppImage
./ExamForge-1.0.0.AppImage
```

If FUSE 2 is unavailable, run `./ExamForge-1.0.0.AppImage --appimage-extract-and-run`.

Debian/Ubuntu:

```bash
sudo apt install ./ExamForge-1.0.0.deb
examforge
```

The `.deb` metadata uses the reserved placeholder `examforge.invalid` for maintainer and
homepage. Replace it before public distribution. Package and main-process migration behavior
were verified under WSL2 Kali; interactive window testing on a physical Linux desktop is
still a follow-up.

### Android

- **APK:** enable installation from the file manager/browser, open
  `ExamForge-1.0.0-release.apk`, and confirm. The APK is signed for release with the local
  ExamForge keystore (v2 signature verified, `CN=ExamForge`), not with a Play Store key.
- **AAB:** `ExamForge-1.0.0-release.aab` is the Play-upload format. It is not published to
  Google Play in this delivery.
- The app requests no network permission and disables Android cloud backup. Data stays in the
  app's native SQLite database. Android backup export is a logical JSON snapshot shared
  through the system sheet; restore is not available.

### PWA

```bash
npm run build:web
# serve dist/ over HTTPS (or localhost) and send frame-ancestors as a header
```

Use a secure context (`https://` or `localhost`). Do not aggressively cache `index.html`,
`sw.js`, or `manifest.webmanifest`. Send:

```http
Content-Security-Policy: frame-ancestors 'none'
X-Frame-Options: DENY
```

The app's own meta CSP already restricts scripts, styles, connections, workers, and objects;
`frame-ancestors` must come from the HTTP response.

## Verification summary

| Gate | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` | 15 files / 112 tests pass |
| `npm run build:web` | Pass; PWA precaches 71 entries |
| `npm run build:desktop` | Pass; renderer + main/preload bundles |
| `npm run test:e2e` | 12 Chromium tests pass, including the 18-step journey |
| `npm run perf:large` | 100/500/1,000-question import/start/open/save/submit pass |
| PWA smoke | 13 checks pass on a disposable origin |
| Windows packaged smoke | 12 checks in the final rerun, including window resize |
| Windows installer smoke | 11 checks in Phase 7; reinstall retains data; uninstall preserves database |
| Android debug smoke | 11 checks including native SQLite inspection and logical backup |
| Android release smoke | 10 UI/backup checks; native inspection skipped (not debuggable) |
| Linux package inspection | `.deb` metadata, packaged main process, migration, 10-table schema verified; UI pending |

Detailed evidence: [`PLAN.md`](PLAN.md), [`TESTING.md`](TESTING.md), and
[`BUILD.md`](BUILD.md).

## Versioning

- Application releases follow semantic versioning. `1.0.0` is the first release.
- SQLite migrations are append-only and carry integer versions; schema `1` ships here.
- Imported test documents carry an independent `schemaVersion: "1.0"`.
- An application update must never delete local data. Back up the database before replacing
  an installation if the data matters.
- The repository is tagged `v1.0.0`, the tag is pushed to origin, and the release is
  published at <https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0>. The tag
  marks release commit `ea03809`; later documentation-only commits may follow on `main`.

## Known limitations

- Android restore is unsupported; only logical JSON export/share is implemented.
- In-app backup restore is unsupported on all platforms. Exported SQLite files can be opened
  with standard tools; restoring is a manual file replacement while the app is closed.
- Linux interactive UI, Windows/macOS code signing, and Android Play publishing are not part
  of this delivery.
- PWA multi-tab protection depends on Web Locks; older browsers fall back to one unsynchronized
  writer.
- The full accessibility audit and real-device Markdown/image/zoom matrix remain follow-ups.
- Local files are not encrypted at rest; rely on OS full-disk encryption.
- The `.deb` maintainer/homepage are placeholders.
