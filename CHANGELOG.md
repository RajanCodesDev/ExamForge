# Changelog

All notable changes to ExamForge are recorded here. This project follows semantic versioning.

## Unreleased

### Added

- Onboarding asks new and not-yet-configured profiles to choose a target paper (`ASRB
  Prelims` or `ASRB Mains`, schema v7) before entering the app, with a note that it can be
  changed in Settings; Settings now includes a Target paper card.
- Daily Quiz tab and cloud-published daily ASRB papers: 15 General Knowledge + 15 English
  single-choice questions (30 marks, +1 correct / −0.25 wrong, 30-minute default) loaded for
  the profile's target paper, validated with strict Zod schemas, cached locally in schema v8
  `daily_quiz_cache`, and run through the normal exam engine without appearing in or being
  deleted from the personal Test library.
- Daily Quiz upload API documentation and generator assets: `docs/DAILY-QUIZ.md` (endpoint,
  payload format, responses, ASRB source briefs, chatbot system prompt, memory/scheduling
  guidance), `public/samples/sample-daily-quiz.json`, Supabase migration for `daily_quizzes`,
  and the token-protected `upload-daily-quiz` Edge Function.
- Test library exam sections (`ASRB Prelims`, `ASRB Mains`, `NET English`) stored as
  library metadata on `tests.exam` (schema v6), with exam filters, per-card assignment from
  the action menu, and propagation through shared profile snapshots.
- Future cloud migration runbook in `docs/CLOUD-MIGRATION.md`, indexed from `README.md`,
  covering Supabase export, Docker Postgres restore, roles/RLS, upload-service replacement,
  cutover, rollback, and backups.
- Import all tests from a searched username in one snapshot fetch. The bulk import skips
  tests the current profile already imported, counts invalid shared definitions, and gives
  incoming tests with a conflicting source ID a unique local test ID.
- Per-test delete in each library card's action menu and long-press multi-select with
  validated atomic bulk deletion. Past attempts and results remain available.

### Changed

- Removed the redundant Global Library section from the Test library and design preview.
- Shared test previews show their exam section; single-test import uses the same
  collision-safe import path. Importing an existing shared version links it to the current
  profile's library, while an identical re-import by the same profile remains a no-op.
- Help now documents Daily Quiz, target paper selection, and the upload/generator docs.
- Restoring an older cloud snapshot runs forward migrations so restored profiles gain the
  target-paper and Daily Quiz cache schema; backup validation recognizes the new migration
  names.

### Fixed

- A released long-press no longer swallows the next card tap when the browser emits no
  click event for the completed long press.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test` (27 files / 178 tests), and
  `npm run test:e2e` (20 Chromium tests) pass.
- Supabase deployment of `daily_quizzes` and `upload-daily-quiz` remains an external setup
  step documented in `docs/DAILY-QUIZ.md`; live upload was not exercised from this
  environment.

## 1.2.2 — 2026-12-22

### Added

- Hosted GitHub Pages PWA deployment, served at
  <https://rajancodesdev.github.io/ExamForge/> and updated automatically from `main`.
- Cross-device cloud profiles through the embedded Supabase backend: signed-in profiles upload
  SQLite snapshot images, the login screen can open a profile by username on another device,
  and profile deletion removes the cloud snapshot.
- Username test discovery: searching a username in the Test library lists tests from that
  profile's uploaded snapshot and lets another profile import them, with no separate share step.
- Per-profile test deletion (schema v5): deleting a test removes it from the deleting profile's
  library and snapshot while profiles that already imported it keep their copies; immutable
  versions, attempts, and history stay readable, and re-importing clears the tombstone.
- Auto-activating PWA service worker updates: outside an attempt the app reloads to apply an
  update automatically, while an exam shows a reload notice instead.

### Changed

- Android now uses the same sql.js + IndexedDB database engine as the web/PWA build instead of
  a separate native SQLite database, so profiles, tests, and backups follow the same cloud
  snapshot path on every platform. The Capacitor SQLite plugin was removed. Android reports
  `versionCode` 5 / `versionName` 1.2.2.
- Repositioned the app around its current cross-device, cloud-synced model: removed
  local-first/offline-first claims and local-profile wording from the UI, package metadata,
  PWA manifest, README, repository description, and supporting docs.
- The leaderboard no longer labels itself as a local-only ranking and drops the local-device
  warning copy.
- Profile creation no longer asks for initials.
- Help, README, build, testing, security, architecture, and release docs were refreshed for the
  hosted/cloud-synced app and updated platform smoke scripts.

### Fixed

- Corrected the embedded Supabase project URL.
- Cloud request errors now surface object-shaped error messages instead of `[object Object]`.
- Prevented a profile-deletion snapshot from being revived by a later upload.
- Removed the single-tab writer lock so the PWA can open a second tab; concurrent tabs share
  one IndexedDB database without a cross-tab writer lock.
- Refreshed the browser/Android smoke scripts for current auth headings, strict-mode library
  links, and auto-updating service worker behavior.

### Verification

- `npm run typecheck`, `npm run lint`, `npm audit --omit=dev` (0 vulnerabilities), `npm test`
  (24 files / 156 tests), and `npm run test:e2e` (14 Chromium tests) pass.
- `npm run build:web`, `npm run build:pages`, `npm run build:desktop`, and `npm run package:win`
  pass; Windows packaged smoke passes 12 checks.
- Android `assembleRelease bundleRelease` passes with the existing release keystore; APK
  Signature Scheme v2 and AAB JAR signatures verify; release APK smoke passes 11 checks.
- PWA smoke passes 12 checks including offline reload and auto-update reload.

## 1.2.0 — 2026-12-05

### Added

- Bring-your-own-key AI test generation for OpenAI-compatible providers, with four modes:
  brand-new exam, weak-area practice from graded history, unit test (subject + chapter), and
  subject test. Responses are validated against the import schema with app-assigned IDs, marks,
  and scoring, previewed, and then imported as an immutable library version.
- Electron stores the AI key with OS-backed `safeStorage` and makes provider requests from the
  main process; web/Android use device-local storage and native HTTP. Keys are never written to
  SQLite, exports, or backups.
- Hardened AI prompt with `<request>` delimiters, prompt-injection rules, and strict JSON output
  contract, plus size, timeout, redirect, and response-shape limits.
- Mid-exam pause/resume. Pausing flushes autosaved answers, freezes the persisted deadline
  across reloads and app restarts, hides the questions, and excludes paused time from
  results. The dashboard marks paused attempts and resumes them on the same question.

### Verification

- 20 Vitest files / 146 tests, 14 Playwright E2E tests (including a mocked-provider AI journey),
  typecheck, lint, PWA build, and an Android debug APK build pass.

## 1.1.0 — 2026-12-04

### Added

- Passwordless local profiles with optional PINs, profile switching, isolated attempts, and
  preserved legacy password-account login.

### Fixed

- Profile switching from the login screen now opens PIN unlock for PIN-protected profiles,
  switches passwordless profiles without a PIN in one tap, and routes legacy password
  accounts to password sign-in.
- Import, library, archive/restore, import history, and test export for every authenticated
  local profile; central administration remains intentionally deferred.
- Validated deterministic `examforge-result` `1.0` JSON exports from results and history,
  including Unicode-safe historical question snapshots and answer/score details.
- Help documentation with valid import/result examples and copy actions; sample buttons now
  populate the import editor without navigation or downloads.
- Automatic snapshots with retention metadata, SHA-256 sidecars, Electron staged restore,
  browser SQLite restore, and Android logical JSON restore.
- Safer service-worker update prompting, external Markdown image request blocking, and
  StrictMode-safe storage-driver cleanup.

### Verification

- 117 Vitest tests, 12 Playwright E2E tests, typecheck, lint, PWA build, desktop build, Android
  sync/debug build, and 11 native Android WebView smoke checks pass.

### Known limitations

- Fresh-install/cross-install backup portability is not yet verified.
- Interactive Linux UI testing and the full WCAG 2.2 AA audit remain follow-ups.

## 1.0.0 — 2026-12-03

First verified release: installable PWA, Windows NSIS desktop app, Linux AppImage/`.deb`, and
signed Android APK/AAB from one React + TypeScript + SQLite codebase. Published as
[GitHub release v1.0.0](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0).

### Added

- Versioned JSON test import with Zod validation, preview, duplicate detection, warnings,
  immutable test versions, archive/restore, import history, and immutable version export.
- Six question renderers: single choice, multiple choice, true/false, assertion/reason,
  match-the-following, and ordering, with Markdown, GFM tables, KaTeX math, highlighted code,
  bilingual/Hindi content, and data-URI images.
- Exam engine with deadline-derived timer, autosaved answers/current question/marks,
  keyboard navigation, question palette, submit confirmation, one-shot expiry submission,
  leave/resume, and crash/reload recovery.
- Scoring with negative marking, all-or-nothing and partial-credit modes, section/topic
  breakdowns, immutable results, review filters, attempt history, and retakes.
- Dashboard, analytics, score trends, subject/weak-topic metrics, and a local leaderboard
  with best-result-per-account, test/subject/date filters, and deterministic tie-breaking.
- Local accounts, first-account administrator provisioning, PBKDF2-HMAC-SHA256 passwords,
  session restoration, password change, profile metrics, and service-boundary authorization.
- PWA installability/offline precache, service-worker update notice, and Web Locks
  single-writer guard.
- Electron shell with sandboxed renderer, validated SQL IPC, `better-sqlite3` persistence,
  WAL, migrations, and a main-process SQLite backup dialog.
- Capacitor Android app with native SQLite, lifecycle handling, force-stop recovery, no
  network permission, disabled cloud backup, and logical JSON backup sharing.
- Windows NSIS installer, Linux AppImage/`.deb`, signed Android APK/AAB, and documented build
  and smoke procedures.
- Playwright E2E configuration with 12 tests, including a named 18-step journey, expiry,
  backup/reopen, leaderboard, and responsive navigation.
- 100/500/1,000-question performance harness and recorded import/start/open/save/submit
  timings.
- Release, testing, security/threat-model, architecture, import-format, and build docs.

### Security

- Generic login errors, timing-safe password verification, current-password checks, and
  duplicate-account handling.
- Service-level administrator checks for import, archive/restore, import history, and export.
- Ownership-scoped attempt/result/history/profile queries.
- Electron IPC sender validation, SQL parameter validation, statement allowlist, denied
  permissions/webviews, and restricted navigation.
- Production CSP, sanitized Markdown, no runtime network access, and Android `INTERNET`
  removal.
- `npm audit --omit=dev`: 0 production vulnerabilities. Build/test toolchain advisories are
  documented with disposition in `docs/SECURITY.md`.

### Known limitations

- Android and in-app backup restore are unsupported; exported SQLite/JSON copies are for
  retention/inspection and manual recovery.
- Interactive Linux window testing, remote CI, code signing, and Play publishing are pending.
- PWA multi-tab protection requires Web Locks.
- `.deb` maintainer/homepage use placeholder `examforge.invalid` values.
- Full WCAG 2.2 AA and real-device content-matrix audits remain follow-ups.
