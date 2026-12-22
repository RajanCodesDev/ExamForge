# Changelog

All notable changes to ExamForge are recorded here. This project follows semantic versioning.

## Unreleased

### Changed

- Repositioned the app around its current cross-device, cloud-synced model: removed
  local-first/offline-first claims and local-profile wording from the UI, package metadata,
  PWA manifest, README, repository description, and supporting docs.
- The leaderboard no longer labels itself as a local-only ranking and drops the local-device
  warning copy.
- Android now uses the same sql.js + IndexedDB database engine as the web/PWA build instead of
  a separate native SQLite database, so profiles, tests, and backups follow the same cloud
  snapshot path on every platform. The Capacitor SQLite plugin was removed.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test` (24 files / 156 tests), and
  `npm run build:pages` pass.
- Android `assembleDebug assembleRelease bundleRelease` passes with the existing release
  keystore; APK Signature Scheme v2 verifies. Debug APK passed all 12 WebView smoke checks
  (including cloud snapshot upload and IndexedDB SQLite inspection); the signed release APK
  passed all 11 UI/cloud/backup checks.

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
