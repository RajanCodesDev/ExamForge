# ExamForge

[Hosted app](https://rajancodesdev.github.io/ExamForge/) · [Releases](https://github.com/RajanCodesDev/ExamForge/releases) · [Plan](docs/PLAN.md)

ExamForge is a cross-device examination platform built with React 19, TypeScript, Vite, and
SQLite. It runs as a hosted, installable PWA, a Windows/Linux Electron desktop app, and a
Capacitor Android app from one codebase. Profiles sync through an embedded Supabase backend:
signing in uploads the current database snapshot so the same profile can be opened on another
device, and searching a username discovers the tests that profile imported. Each device keeps
a local SQLite working copy (IndexedDB on web/PWA/Android, `better-sqlite3` on Electron) so the
app keeps working offline; cloud sync/discovery, the Daily Quiz download, and opt-in AI
generation are the only network services.

The eight delivery phases in [`docs/PLAN.md`](docs/PLAN.md) are verified: foundation,
versioned JSON import, exam engine, scoring/results, analytics/history, accounts and the
leaderboard, platform packaging, and QA/release. Version 1.2.2 adds hosted deployment, cross-device cloud profiles, username-based test
discovery, per-profile test deletion, and a shared web database engine on Android.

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
  test temporarily, while deleting a test removes it only from your own library and uploaded
  snapshot (profiles that already imported it keep their copy) and never deletes history.
- Scoring with negative marks, all-or-nothing and partial-credit modes, section/topic
  breakdowns, analytics, attempt history, and leaderboard filters/ties.
- Profiles: passwordless profiles with optional PINs plus password accounts, PBKDF2 hashing,
  session restoration, password change, profile switching, and account-scoped authorization.
  New profiles choose a target paper during onboarding (`ASRB Prelims` or `ASRB Mains`), which
  can be changed later in Settings.
- Daily Quiz: one cloud-published ASRB paper per day with 15 General Knowledge and 15 English
  single-choice questions, 30 marks at +1 correct / −0.25 wrong, and a 30-minute default timer.
  The selected target paper decides which quiz loads; papers are validated, cached locally for
  offline use, kept out of the personal Test library, and run through the normal exam engine.
  Upload endpoint, JSON payload format, and a chatbot system prompt are documented in
  [`docs/DAILY-QUIZ.md`](docs/DAILY-QUIZ.md).
- Cloud profiles and test discovery: while signed in, the app uploads changed profile snapshots
  to the embedded cloud backend; the login screen can load a profile from another device by
  username, and the Test library can search a username to browse that profile's tests, import
  one, or import all new tests at once (tests already in your library are skipped and
  conflicting test IDs are kept unique). Exam sections (`ASRB Prelims`, `ASRB Mains`,
  `NET English`) organize the library, and tests can be deleted from each card's action menu
  or long-pressed to select several for bulk deletion.
- Installable PWA hosted on GitHub Pages with Workbox offline precache and automatic update
  reload outside an exam (with a reload notice during an attempt); Electron with
  `better-sqlite3` and an OS save dialog for SQLite backups; Android with the same sql.js +
  IndexedDB engine as the PWA, cloud profile snapshots, force-stop recovery, and a portable
  backup share sheet.
- SQLite schema v8 with forward-only migrations, profile fields and target-paper preference,
  Daily Quiz cache, pause state, profile soft delete, per-profile test deletion tombstones,
  optional exam-section metadata, foreign keys, indexes, and immutability triggers.

## TODO / FUTURE DEVELOPMENT

### Deferred: Administrator Functionality

- Central administrator accounts.
- Administrative dashboard.
- Central test distribution.
- User management.
- Global test management.
- Server-side administrative permissions.

These features are intentionally deferred and are not implemented. Import and library access
are available to every profile.

## Quick start

Use the hosted app at
[`https://rajancodesdev.github.io/ExamForge/`](https://rajancodesdev.github.io/ExamForge/),
or run it locally. Prerequisites: Node.js 24+ and npm 11+.

```bash
npm ci
npm run dev
```

Open the printed URL (normally `http://localhost:5173`). Create a profile or retain an existing
password account, import a paper from the library or search a username for tests, and start an
attempt. Use **Settings → Export backup** to create a portable copy.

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
| `npm run build:pages` | Production PWA with the `/ExamForge/` base path for GitHub Pages |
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

Cloud sync → Supabase `profile_backups` (per-username SQLite snapshots)
Daily Quiz → Supabase `daily_quizzes` (published payloads) → validated local cache
```

The cloud backend can later move to self-hosted Docker Postgres using the runbook in
[`docs/CLOUD-MIGRATION.md`](docs/CLOUD-MIGRATION.md).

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
  malformed model output leave the app unchanged and usable.

## Data and privacy

- Profile snapshots, including the SQLite database image, sync to the embedded Supabase
  database so a profile can be opened on another device and its imported tests found by
  username. The `profile_backups` table is readable by anyone holding the public client key;
  do not treat cloud-backed profiles as private. There is no telemetry. The other network
  requests are static PWA assets and opt-in AI generation calls to the provider you configure.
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
  IndexedDB database. Use cloud profile restore or a portable backup to move data across
  origins.
- Browser E2E and smoke tests use disposable Playwright contexts and never touch an existing
  user's localhost data.

### Cloud sync backend (embedded configuration)

The app syncs profile snapshots through a shared Supabase backend so a profile's tests can be
found by searching its username and its database snapshot can be opened on another device. The
project URL and publishable key are compiled into the bundle; users never paste credentials.
Configure them in one of two ways:

1. **Embedded (default):** set `EMBEDDED_SUPABASE_URL` and `EMBEDDED_SUPABASE_ANON_KEY` in
   [`src/config/cloud.ts`](src/config/cloud.ts) and rebuild.
2. **Build-time override:** export `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before
   `npm run build:web` / `npm run build:pages`. The GitHub Pages workflow reads the repository
   variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`, so a public build can be configured without
   committing values.

The anon key is a public client key; row-level security policies, not key secrecy, protect the
data. Never embed the service-role key. Leave both values empty to build without cloud sync.

The embedded backend keeps a per-username database snapshot in `profile_backups` so a profile
created in one browser, desktop app, or Android device can be opened from another device:
signing in uploads changed snapshots automatically, and the login screen's **Open a profile
from another device** box downloads the latest snapshot by username. The same snapshot powers
user test discovery: searching a username on the Test library page lists the tests that profile
imported. Open one to preview and import it, or choose **Import all tests** to add every test
not already in your library in one pass (already-imported tests are skipped and conflicting
source IDs receive a unique local test ID). Exam sections label tests without changing their
versioned definitions, and each library card's action menu can assign an exam or delete the
test; long-press a card to select several tests for bulk deletion. There is no separate
"share" step because the snapshot uploads automatically whenever the profile changes. Deleting
a test removes it from your library and your uploaded snapshot, but profiles that already
imported it keep their own copy. Because the table is readable by anyone holding the public
key, do not treat cloud-backed profiles as private.

## Builds and release

The hosted PWA is deployed automatically to GitHub Pages by
[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) on every push to
`main`: [`https://rajancodesdev.github.io/ExamForge/`](https://rajancodesdev.github.io/ExamForge/).

Platform artifacts are kept under `release/` (ignored by Git):

| Target | Artifact |
|---|---|
| Hosted PWA | `https://rajancodesdev.github.io/ExamForge/` (or `dist/` over HTTPS/localhost) |
| Android | `release/ExamForge-1.2.2-release.apk`, `release/ExamForge-1.2.2-release.aab` |
| Windows | `release/ExamForge-1.2.2-Setup.exe` (NSIS) |
| Linux | `release/ExamForge-1.2.0.AppImage`, `release/ExamForge-1.2.0.deb` (last built for 1.2.0; rebuild on Linux for 1.2.2) |
| PWA archive | `release/ExamForge-1.2.2-PWA.zip` |

Exact checksums, installation notes, and per-target verification evidence are in
[`docs/RELEASE.md`](docs/RELEASE.md). Toolchain instructions live in
[`docs/BUILD.md`](docs/BUILD.md).

## Testing and security

- 27 Vitest files / 178 unit and integration tests, 20 Playwright E2E tests (including the
  named 18-step journey, pause/resume across reload, a mocked-provider AI generation journey,
  onboarding and Settings paper changes, and a mocked Daily Quiz journey), and platform smoke
  scripts for PWA, Electron, and Android.
- Large-paper harness measured import/start/open/save/submit at 100, 500, and 1,000 questions.
- Test strategy, commands, fixtures, and measured timings: [`docs/TESTING.md`](docs/TESTING.md).
- Threat model, controls, dependency audit, and residual risks: [`docs/SECURITY.md`](docs/SECURITY.md).
- Release notes: [`CHANGELOG.md`](CHANGELOG.md).

## Known limitations

- Android restore uses the same portable-backup path as the PWA. Profiles created by the older
  native-SQLite Android build are not imported automatically; export a backup from that build
  first, or open the profile from its cloud snapshot.
- Daily Quiz uploads require the `daily_quizzes` table migration and `upload-daily-quiz` Edge
  Function to be deployed to Supabase with a secret `DAILY_QUIZ_UPLOAD_TOKEN` (see
  [`docs/DAILY-QUIZ.md`](docs/DAILY-QUIZ.md)). Until then the app shows the not-published or
  offline-cache state. The app validates structure, not factual correctness of uploaded
  questions.
- Cloud profile snapshots are public to anyone holding the embedded publishable key. Do not
  store sensitive content or rely on cloud backups for confidentiality.
- Linux AppImage/`.deb` (last built for 1.2.0) were built and the packaged main process/migrations
  verified under WSL2. Interactive window testing on a real Linux desktop is still pending.
- GitHub Pages deployment is automated; code signing and release publishing are manual.
  Android release signing uses environment variables and a keystore stored outside the repository.
- The `.deb` maintainer/homepage use reserved `examforge.invalid` placeholders; replace them
  before public distribution.
- Multiple browser tabs share one IndexedDB database and there is no cross-tab writer lock;
  concurrent tabs can overwrite newer state (last writer wins). Use one tab per profile.
- `frame-ancestors` cannot be enforced from a meta CSP; deployment must send it (or
  `X-Frame-Options`) as an HTTP header.
- The full WCAG 2.2 AA audit and real-device Markdown/image/zoom matrix remain follow-ups.
- Device databases can be read or modified with external tools; this is not a tamper-proof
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
- [`docs/DAILY-QUIZ.md`](docs/DAILY-QUIZ.md) — Daily Quiz upload API, payload format, and generator prompt
- [`docs/CLOUD-MIGRATION.md`](docs/CLOUD-MIGRATION.md) — future migration from Supabase to self-hosted Docker Postgres
- [`docs/BUILD.md`](docs/BUILD.md) — Windows/Linux/Android/PWA build and smoke instructions
- [`docs/TESTING.md`](docs/TESTING.md) — test matrix, E2E, performance, platform smoke evidence
- [`docs/SECURITY.md`](docs/SECURITY.md) — threat model, controls, audit, residual risk
- [`docs/RELEASE.md`](docs/RELEASE.md) — artifacts, checksums, install/verify, limitations
- [`docs/PLAN.md`](docs/PLAN.md) — phase checklist and verification evidence
- [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) — requirement-by-requirement status

## License

Unlicensed source. All rights reserved. Do not redistribute without permission.
