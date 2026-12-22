# ExamForge 1.2.0

ExamForge is an offline-first examination platform built with React 19, TypeScript, Vite, and
SQLite. It runs as an installable PWA, a Windows/Linux Electron desktop app, and a Capacitor
Android app from one codebase. Tests, answers, attempts, results, accounts, and analytics stay
on the device, while profile snapshots sync to an embedded cloud database so the same profile
can be opened on another device and its tests found by username. The only other network
request is opt-in AI generation with your own provider key; everything else works offline.

The eight delivery phases in [`docs/PLAN.md`](docs/PLAN.md) are verified: foundation,
versioned JSON import, exam engine, scoring/results, analytics/history, accounts and the local
leaderboard, platform packaging, and QA/release.

## What works

- Six question renderers: single choice, multiple choice, true/false, assertion/reason,
  match-the-following, and ordering, including Markdown, GFM tables, math, code, Hindi, and
  Unicode content.
- Bring-your-own-key AI generation with four modes (brand-new exam, weak-area practice, unit
  test, subject test) through any OpenAI-compatible chat-completions provider. Responses are
  validated against the import schema, assigned safe IDs and marks by the app, previewed, and
  only then added to the library.
- Deadline-derived timer that survives reload/restart, mid-exam pause/resume with a frozen
  deadline, one-shot expiry submission, autosaved answers/current question/marks, and
  leave/resume from the dashboard or history.
- Immutable test versions, attempt snapshots, results, and review; archive/restore hides a
  test temporarily, while deleting a test removes it only from your own library (profiles
  that already imported it keep their copy) and never deletes history.
- Scoring with negative marks, all-or-nothing and partial-credit modes, section/topic
  breakdowns, analytics, attempt history, and local leaderboard filters/ties.
- Local password accounts plus passwordless profiles with optional PINs, PBKDF2 hashing,
  session restoration, password change, profile switching, and account-scoped authorization.
- Installable PWA with Workbox offline precache and an update notice; Electron with
  `better-sqlite3` and an OS save dialog for SQLite backups; Android with the same
  sql.js + IndexedDB engine as the PWA, cloud profile snapshots, force-stop recovery, and a
  portable backup share sheet.
- SQLite schema v5 with forward-only migrations, local profile fields, pause state, profile
  soft delete, per-profile test deletion tombstones, foreign keys, indexes, and immutability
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
                                              ├─ sql.js + IndexedDB (web/PWA/Android)
                                              └─ better-sqlite3 + IPC (Electron)
```

The renderer never executes SQL directly. Imported definitions are validated with Zod,
hashed, and stored as immutable versions. Attempts snapshot question content and scoring
inputs so later imports cannot rewrite historical results. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the module map, schema, lifecycle, and
risk register.

## AI generation (bring your own key)

Open **Settings → AI exam generator**, enter an OpenAI-compatible base URL (for example
`https://api.openai.com/v1`, OpenRouter, Groq, or a local server on `http://localhost`), a
model name, and your API key. Requests go to `<baseUrl>/chat/completions`; no key or prompt is
sent anywhere else. Then open **Generate with AI** and pick a mode:

| Mode | What it needs | What it does |
|---|---|---|
| Brand-new exam | Subject, optional focus topics | A fresh paper on that subject |
| Target weak areas | Graded attempt history | Practice on your lowest-accuracy topics |
| Unit test | Subject and chapter/unit | A chapter-scoped paper |
| Subject test | Subject name | A balanced full-subject paper |

Each generated paper is validated against the same Zod schema as imported tests, given
app-owned IDs, marks, and scoring settings, and shown for review before you add it to the
library. HTML, scripts, links, and remote images are rejected by the prompt and the parser.

Notes:

- HTTPS is required. Plain HTTP is allowed only for loopback model servers.
- Browser/PWA builds need the provider to allow browser CORS requests. Electron and Android
  send the request outside the webview, so they are not subject to CORS.
- Weak-area mode needs at least one graded attempt; only topic names and accuracy percentages
  are sent.
- Generation is capped at 50 questions and 240 minutes per paper. Timeouts, rate limits, and
  malformed model output leave the app unchanged and fully usable offline.

## Data and privacy

- Exam, result, and account data is local-first. Profile snapshots sync to the embedded cloud
  database so a profile can be opened on another device and its tests found by username; there
  is no telemetry or account server. The only other network requests are opt-in AI generation
  calls to the provider you configure.
- AI keys are never written to the app database, exports, or backups. Electron encrypts the
  key with the OS credential store (`safeStorage`) in the main process; web and Android keep
  it in device-local browser storage. Requests from the desktop app are made by the main
  process, so the renderer never sees the saved key after it is written.
- AI requests contain the form values you enter plus a hardened system prompt. Weak-area mode
  sends only weak topic names and accuracy percentages, never individual answers or profile
  data. Generated content is validated and you must review it before it enters the library.
- Android declares the `INTERNET` permission for cloud profile snapshots, username test
  discovery, and opt-in AI generation.
- All platforms export a portable backup archive. Desktop saves a file, web downloads it, and
  Android shares it through the system sheet.
- In-app restore accepts an exported SQLite file or portable backup archive. Do not replace a
  live database file while the app is running.
- Each browser origin (`localhost`, `127.0.0.1`, a LAN IP, an HTTPS host) keeps its own
  IndexedDB database. Do not assume data follows a URL change; use the cloud profile restore
  or a portable backup instead.
- Browser E2E and smoke tests use disposable Playwright contexts and never touch an existing
  user's localhost data.

### Cloud sync backend (embedded configuration)

The web build can talk to a shared Supabase backend so a profile's tests can be found by
searching its username and its database snapshot can be opened on another device. The project
URL and publishable key are compiled into the bundle; users never paste credentials. Configure
them in one of two ways:

1. **Embedded (default):** set `EMBEDDED_SUPABASE_URL` and `EMBEDDED_SUPABASE_ANON_KEY` in
   [`src/config/cloud.ts`](src/config/cloud.ts) and rebuild.
2. **Build-time override:** export `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before
   `npm run build:web` / `npm run build:pages`. The GitHub Pages workflow reads the repository
   variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`, so a public build can be configured without
   committing values.

The anon key is a public client key; row-level security policies, not key secrecy, protect the
data. Never embed the service-role key. Leave both values empty to ship a local-only build.

The embedded backend keeps a per-username database snapshot in `profile_backups` so a profile
created in one browser, desktop app, or Android device can be opened from another device:
signing in uploads changed snapshots automatically, and the login screen's **Open a profile
from another device** box downloads the latest snapshot by username. The same snapshot powers
user test discovery: searching a username on the Test library page lists the tests that profile
imported, and opening one lets you import it into your own library. There is no separate
"share" step because the snapshot uploads automatically whenever the profile changes. Deleting
a test removes it from your library and your uploaded snapshot, but profiles that already
imported it keep their own copy. Because the table is readable by anyone holding the public
key, do not treat cloud-backed profiles as private.

## Builds and release

Verified 1.2.0 artifacts are under `release/` (ignored by Git):

| Target | Artifact |
|---|---|
| Windows | `release/ExamForge-1.2.0-Setup.exe` (NSIS) |
| Linux | `release/ExamForge-1.2.0.AppImage`, `release/ExamForge-1.2.0.deb` |
| Android | `release/ExamForge-1.2.0-release.apk`, `release/ExamForge-1.2.0-release.aab` |
| PWA | `release/ExamForge-1.2.0-PWA.zip` (or `dist/` over HTTPS/localhost) |

The tagged release is published at
[`v1.2.0`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.2.0) with the six
binaries and `SHA256SUMS-1.2.0.txt` attached. Exact checksums, installation notes, and
per-target verification evidence are in [`docs/RELEASE.md`](docs/RELEASE.md). Toolchain
instructions live in [`docs/BUILD.md`](docs/BUILD.md).

## Testing and security

- 24 Vitest files / 156 unit and integration tests, 14 Playwright E2E tests (including the
  named 18-step journey, pause/resume across reload, and a mocked-provider AI generation
  journey), and platform smoke scripts for PWA, Electron, and Android.
- Large-paper harness measured import/start/open/save/submit at 100, 500, and 1,000 questions.
- Test strategy, commands, fixtures, and measured timings: [`docs/TESTING.md`](docs/TESTING.md).
- Threat model, controls, dependency audit, and residual risks: [`docs/SECURITY.md`](docs/SECURITY.md).
- Release notes: [`CHANGELOG.md`](CHANGELOG.md).

## Known limitations

- Android restore now uses the same portable-backup path as the PWA. Profiles created by the
  older native-SQLite Android build are not imported automatically; export a backup from that
  build first, or open the profile from its cloud snapshot.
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
- AI-generated questions can be factually wrong or poorly worded. The app validates structure,
  not correctness, so review every paper before use. Browser and Android builds store the API
  key in device-local storage rather than an OS keyring; use a scoped, revocable key and remove
  it on shared devices.
- Pausing is derived from the persisted deadline, so changing the device clock can extend or
  shorten a paused attempt's remaining time even though paused seconds are excluded from the
  recorded result.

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
