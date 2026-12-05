# ExamForge 1.0.0

ExamForge is an offline-first examination platform built with React 19, TypeScript, Vite, and
SQLite. It runs as an installable PWA, a Windows/Linux Electron desktop app, and a Capacitor
Android app from one codebase. Tests, answers, attempts, results, accounts, and analytics stay
on the device; the app makes no network requests at runtime.

The eight delivery phases in [`docs/PLAN.md`](docs/PLAN.md) are verified: foundation,
versioned JSON import, exam engine, scoring/results, analytics/history, accounts and the local
leaderboard, platform packaging, and QA/release.

## What works

- Six question renderers: single choice, multiple choice, true/false, assertion/reason,
  match-the-following, and ordering, including Markdown, GFM tables, math, code, Hindi, and
  Unicode content.
- Deadline-derived timer that survives reload/restart, mid-exam pause/resume with a frozen
  deadline, one-shot expiry submission, autosaved answers/current question/marks, and
  leave/resume from the dashboard or history.
- Immutable test versions, attempt snapshots, results, and review; archive/restore never
  deletes history.
- Scoring with negative marks, all-or-nothing and partial-credit modes, section/topic
  breakdowns, analytics, attempt history, and local leaderboard filters/ties.
- Local password accounts plus passwordless profiles with optional PINs, PBKDF2 hashing,
  session restoration, password change, profile switching, and account-scoped authorization.
- Installable PWA with Workbox offline precache and an update notice; Electron with
  `better-sqlite3` and an OS save dialog for SQLite backups; Android with native SQLite,
  force-stop recovery, and a logical JSON backup share sheet.
- SQLite schema v2 with forward-only migrations, local profile fields, foreign keys, indexes, and immutability
  triggers.

## TODO / FUTURE DEVELOPMENT

### Deferred: Administrator Functionality

- Central administrator accounts.
- Administrative dashboard.
- Central test distribution.
- User management.
- Global test management.
- Server-side administrative permissions.

These features are intentionally deferred and are not implemented. Import and library access
are available to every local profile.

## Quick start

Prerequisites: Node.js 24+ and npm 11+.

```bash
npm ci
npm run dev
```

Open the printed URL (normally `http://localhost:5173`). Create a local profile or retain an
existing password account, import a paper from the library, and start an attempt. Use
**Settings → Export backup** to create a portable copy.

Linux/WSL users may need `build-essential` if the `better-sqlite3` prebuild is unavailable.
If Electron's binary was skipped during install, run `node node_modules/electron/install.js`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Vite development server |
| `npm run typecheck` | TypeScript project check |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit/integration suite |
| `npm run test:e2e` | Playwright E2E; builds web and starts a preview at `127.0.0.1:4173` |
| `npm run perf:large` | 100/500/1,000-question performance harness |
| `npm run build:web` | Production PWA in `dist/` |
| `npm run build:desktop` | Electron renderer plus main/preload bundles |
| `npm run package:win` | Windows NSIS installer in `release/` |
| `npm run package:linux` | Linux AppImage and `.deb` in `release/` (run on Linux) |
| `npm run cap:sync` | Build and sync the native Android web bundle |
| `npm run test:e2e:ui` | Interactive Playwright runner |

## Architecture

```
React UI → application services → repositories → SqlDriver
                                              ├─ sql.js + IndexedDB (web/PWA)
                                              ├─ better-sqlite3 + IPC (Electron)
                                              └─ Capacitor SQLite (Android)
```

The renderer never executes SQL directly. Imported definitions are validated with Zod,
hashed, and stored as immutable versions. Attempts snapshot question content and scoring
inputs so later imports cannot rewrite historical results. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the module map, schema, lifecycle, and
risk register.

## Data and privacy

- All data is local to the device/browser origin. There is no backend, telemetry, or runtime
  network dependency. Android's manifest removes `INTERNET`.
- Desktop and web export a complete SQLite file; Android exports a logical JSON snapshot
  through the system share sheet because the native plugin cannot produce a consistent
  binary copy.
- In-app restore is still being implemented for 1.1; exported SQLite files can be opened with
  standard SQLite tools. Do not replace a live database file while the app is running.
- Each browser origin (`localhost`, `127.0.0.1`, a LAN IP, an HTTPS host) keeps its own
  IndexedDB database. Do not assume data follows a URL change.
- Browser E2E and smoke tests use disposable Playwright contexts and never touch an existing
  user's localhost data.

## Builds and release

Verified 1.0.0 artifacts are under `release/` (ignored by Git):

| Target | Artifact |
|---|---|
| Windows | `release/ExamForge-1.0.0-Setup.exe` (NSIS) |
| Linux | `release/ExamForge-1.0.0.AppImage`, `release/ExamForge-1.0.0.deb` |
| Android | `release/android/ExamForge-1.0.0-release.apk`, `.aab` |
| PWA | `dist/` served over HTTPS (or localhost) |

The tagged release is published at
[`v1.0.0`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0) with the five
binaries and `SHA256SUMS-1.0.0.txt` attached. Exact checksums, installation notes, and
per-target verification evidence are in [`docs/RELEASE.md`](docs/RELEASE.md). Toolchain
instructions live in [`docs/BUILD.md`](docs/BUILD.md).

## Testing and security

- 16 Vitest files / 121 unit and integration tests, 13 Playwright E2E tests (including the
  named 18-step journey and pause/resume across reload), and platform smoke scripts for PWA,
  Electron, and Android.
- Large-paper harness measured import/start/open/save/submit at 100, 500, and 1,000 questions.
- Test strategy, commands, fixtures, and measured timings: [`docs/TESTING.md`](docs/TESTING.md).
- Threat model, controls, dependency audit, and residual risks: [`docs/SECURITY.md`](docs/SECURITY.md).
- Release notes: [`CHANGELOG.md`](CHANGELOG.md).

## Known limitations

- Android restore and automatic persistent snapshot selection remain 1.1 work.
- Linux AppImage/`.deb` were built and the packaged main process/migrations verified under
  WSL2. Interactive window testing on a real Linux desktop is still pending.
- No remote CI or code-signing service is configured; releases are published on GitHub.
  Android release signing uses environment variables and a keystore stored outside the repository.
- The `.deb` maintainer/homepage use reserved `examforge.invalid` placeholders; replace them
  before public distribution.
- PWA multi-tab protection uses the Web Locks API. Browsers without Web Locks fall back to an
  unsynchronized writer; use one tab on those engines.
- `frame-ancestors` cannot be enforced from a meta CSP; deployment must send it (or
  `X-Frame-Options`) as an HTTP header.
- The full WCAG 2.2 AA audit and real-device Markdown/image/zoom matrix remain follow-ups.
- Local-device users can read or modify their own SQLite file; this is not a tamper-proof
  server boundary.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — runtime shape, layering, schema, decisions
- [`docs/IMPORT-FORMAT.md`](docs/IMPORT-FORMAT.md) — JSON test format and validation rules
- [`docs/BUILD.md`](docs/BUILD.md) — Windows/Linux/Android/PWA build and smoke instructions
- [`docs/TESTING.md`](docs/TESTING.md) — test matrix, E2E, performance, platform smoke evidence
- [`docs/SECURITY.md`](docs/SECURITY.md) — threat model, controls, audit, residual risk
- [`docs/RELEASE.md`](docs/RELEASE.md) — artifacts, checksums, install/verify, limitations
- [`docs/PLAN.md`](docs/PLAN.md) — phase checklist and verification evidence
- [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) — requirement-by-requirement status

## License

Unlicensed source. All rights reserved. Do not redistribute without permission.
