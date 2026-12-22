# ExamForge — Implementation Plan and Milestones

Status legend: `[ ]` not started · `[~]` in progress · `[x]` verified · `[!]` blocked

Commit policy: one conventional commit per verified milestone. Never commit a red
typecheck or failing test suite. Keep each commit buildable.

## Phase 0 — Environment and plan

- [x] Clone/inspect skill repositories, install project skills into `.agents/skills`
- [x] Verify skills and document provenance
- [x] Install Node 26.14 LTS (portable, user-local)
- [x] Write architecture document
- [x] Write implementation plan and requirement checklist
- [x] Update `AGENTS.md` with skill routing, context rules, and commit policy
- [x] Scaffold toolchain and verify `npm run typecheck` / `npm test`

**Exit criteria:** the repository has a documented architecture, working toolchain, and
green baseline checks. **Verified 2026-12-03.**

## Phase 1 — Foundation and application shell

Milestones:

- [x] Vite + React + TypeScript project, strict compiler settings
- [x] Tailwind design tokens, light/dark themes, typography and spacing scale
- [x] shadcn-style UI primitives (button, input, card, dialog, alert, tabs, select,
      badge, progress, table, toast, dropdown, switch, separator)
- [x] Responsive app shell, role-aware navigation, route placeholders with real empty
      states (no fake data)
- [x] `SqlDriver` contract and web sql.js driver with IndexedDB flush
- [x] Migration runner + `001_initial` schema, foreign keys, indexes, immutability triggers
- [x] Repository interfaces and initial SQL repositories
- [x] Vitest + Testing Library configured; first migration/driver tests
- [x] Loading/error bootstrap screen for DB failure

**Exit criteria:** app boots, creates a migrated SQLite database, shows empty dashboard,
typecheck and unit/integration tests pass. **Verified 2026-12-03.**

### Verification log — 2026-12-03

Static gates:

- `npm run typecheck` — pass.
- `npm test` — 4 files, 24 tests pass (schema, scoring/timer, migrations, service flow).
- `npm run lint` — pass.
- `npm run build:web` — pass; PWA precaches 44 entries and includes `sql-wasm.wasm`.
- `npm run build:desktop` — pass (`ELECTRON=1`, relative asset base, Electron bundle).

PWA smoke test (built `dist`, Chromium via the in-app browser):

- Registered the first local account; PBKDF2 hash stored, no plaintext.
- Imported `sample-general-knowledge.json`: preview, SHA-256, atomic write, import history.
- Started an attempt; answers survived a full page reload and the countdown continued
  from the persisted deadline.
- Submitted 4 correct answers: 8/16 (50%), 100% accuracy, 4 unanswered; results,
  section/topic breakdown, immutable review, local leaderboard, and analytics all matched.
- Stopped the preview server and reloaded: the service worker served the app offline and
  IndexedDB data remained intact.
- Console clean after removing the meta-only `frame-ancestors` directive.

Electron smoke test:

- Downloaded the Electron 45 runtime locally; `better-sqlite3` 13's N-API prebuild loaded
  under Electron's Node 24 (ABI 150).
- `file://` build initially failed because assets were root-absolute; fixed by a dedicated
  `build:web:electron` with `base: './'` and no service-worker registration.
- Registered a desktop account, imported the technical sample through IPC, and verified
  `users=1`, `tests=1`, `test_versions=1`, `test_imports=1` in the real
  `%APPDATA%\examforge\examforge.sqlite`; a renderer reload kept the test.

Defects found and fixed in this verification:

- Autosave could land after submission and surface a spurious error; the guarded write is
  now a no-op only for `AlreadySubmittedError`.
- Content hashes included the version number, letting unchanged content be re-imported as
  a new version; the hash now ignores `version`, so duplicate content is rejected.
- Capacitor `exportDatabase()` returned logical JSON under a `.sqlite` name; it now fails
  explicitly until a real binary export exists.
- Production CSP lacked `'wasm-unsafe-eval'`, breaking sql.js.
- React hook-order, ref-mutation, and cascading-effect lint errors were fixed rather than
  suppressed.

Still open after Phase 1:

- Windows NSIS and Linux packages have not been built.
- Capacitor/Android cannot be built without the Android SDK and JDK.
- Playwright E2E configuration and the 18-step journey are not written yet. *(Resolved in Phase 8:
  `playwright.config.ts` and `tests/e2e/` now cover this.)*
- Phases 2–6 have working screens and service tests, but their full exit criteria
  (edge cases, keyboard flow, expiry, multi-user isolation) are tracked below.

## Phase 2 — JSON test system and library

- [x] Zod `schemaVersion: "1.0"` test schema for all six question types
- [x] Logical validation: duplicate ids, answer references, marks, sections, totals
- [x] Import preview with errors/warnings and computed statistics
- [x] Transactional import, SHA-256 content hash, version conflict rules
- [x] Test library: search, filters, categories, difficulty, archive, version history
- [x] Test detail page and admin import/import-history screens
- [x] Two sample test JSON files + import-format documentation
- [x] Unit tests for schema/logical validation; integration tests for import atomicity

**Exit criteria:** an admin can import a sample test, see it in the library, re-import a
changed version, and no invalid file leaves partial rows. **Verified 2026-12-03.**

### Verification log — 2026-12-03

- `docs/IMPORT-FORMAT.md` now documents every field, all six question shapes, marking,
  validation, warnings, version/conflict rules, and the import workflow.
- The test library gained a category filter and category badges; the existing subject,
  difficulty, archive, search, and version-history paths were exercised.
- `tests/domain/schema.test.ts` covers unknown fields, duplicate question/option IDs,
  duplicate option text, missing answer references, incomplete matching/ordering,
  penalty/total limits, partial-scoring restrictions, JSON syntax, preview statistics,
  version-independent hashing, and warnings.
- `tests/services/importFlow.test.ts` covers invalid files leaving zero rows, transaction
  rollback on a failed insert, v1 import, no-op duplicate import, same-version conflict,
  changed v2 import with the v1 snapshot and attempt preserved, unchanged-content version
  rejection, category/subject/difficulty/search filters, archive visibility, and subjects.
- Full gates: `npm run typecheck`, `npm run lint`, `npm test` (5 files, 33 tests), and
  `npm run build:web` pass.
- Browser smoke: imported the technical sample through the real file input, saw the
  six-type preview, SHA-256, and warning; imported v1, reloaded, confirmed the import
  history and both tests persisted, and filtered by category and subject.

Known limitation found during the smoke: two PWA tabs each hold a full in-memory SQLite
image and can overwrite the same IndexedDB key (last writer wins). Single-tab use is
verified; cross-tab coordination belongs to the PWA hardening pass.

## Phase 3 — Examination engine

- [x] Type-based renderer registry for six question types
- [x] Markdown, GFM tables, KaTeX, images, code highlighting, Unicode/Hindi
- [x] Exam header, question area, palette with five visual states and legend
- [x] Save & Next, Previous, Clear, Mark for Review, Review & Next, Submit
- [x] Keyboard navigation and accessible controls
- [x] Deadline-based timer engine (pure) + UI display
- [x] Immediate answer/visit/mark persistence and recovery
- [x] Auto-submit on expiry, confirmation dialog before manual submit
- [x] Unit tests for timer/state transitions; integration tests for autosave/recovery

**Exit criteria:** an attempt survives refresh/restart, the timer does not reset, and
expiry submits exactly once. **Verified 2026-12-03.**

### Verification log — 2026-12-03

Automated evidence:

- `tests/components/questionView.test.tsx` (jsdom) covers all six renderers, selection
  payloads, keyboard-reachable ordering controls, Markdown/GFM table/KaTeX/highlighted
  code/Hindi text/a data-URI image, and rejects raw HTML from imported content.
- `tests/domain/timer.test.ts` covers deadline creation, millisecond boundaries, clock
  formatting, invalid timestamps, and elapsed/time-taken clamping.
- `tests/services/examFlow.test.ts` covers lifecycle plus two concurrent timer
  submissions: the second call returns the first result, exactly one result row exists,
  and no late answer is stored.
- UI hardening: one-shot auto-submit (`autoSubmitStarted`), a retry panel when timer
  submission fails, no per-second live-region announcements, a question-change
  announcement, `aria-keyshortcuts` on Previous/Save & Next, and an inline save retry.
- Full gates: `npm run typecheck`, `npm run lint`, `npm test` (8 files, 56 tests),
  `npm run build:web`, and `npm run build:desktop` pass.

Browser smoke (disposable `127.0.0.1:5173` origin, cleaned afterwards):

- Imported the technical sample and answered all six types through the real controls.
- ArrowLeft/ArrowRight moved between questions; palette state and `aria-label` states
  tracked answered, marked, and current questions.
- Submitted manually through the confirmation dialog; result was 30/30, 100%, and the
  attempt history showed one immutable row.
- Reloaded at question 2: answer, mark, and deadline were preserved.
- Closed the tab and opened the attempt URL in a new tab: the same attempt resumed with
  the selected answer and mark; the deadline continued (19:43 remaining) instead of
  resetting.
- Imported a 10-second test; it auto-submitted exactly once at the deadline with
  `submittedVia='timer'`, and history showed one row.
- The timer-submit failure/retry panel was not force-tested in the browser; its logic is
  covered by the shared submit path and the service tests.

### LAN development access — 2026-12-03

- `npm run dev:lan` / `npm run preview:lan` bind Vite to `0.0.0.0`; the dev server
  answered on `http://192.168.29.175:5173/`.
- Plain HTTP is not a secure context, so `crypto.randomUUID` and `crypto.subtle` are
  absent. UUID v4 now falls back to `getRandomValues`; SHA-256 and PBKDF2-HMAC-SHA256
  (600 000 iterations, same stored format) fall back to audited `@noble/hashes`.
- LAN smoke: registered a disposable account, imported the general sample, reloaded and
  resumed an attempt, then signed out and back in (fallback PBKDF2 took about 1.3 s).
- Caveats: no service worker or PWA installation on plain HTTP; IndexedDB is
  origin-specific, so `localhost`, `127.0.0.1`, and the LAN IP hold separate databases.
  LAN mode is for trusted development networks only; production must serve HTTPS.

## Phase 4 — Scoring, submission, results, review

- [x] Per-question scoring for all types, negative marking, partial credit
- [x] Aggregate result: totals, percentage, accuracy, section/topic breakdowns, time
- [x] Atomic submission guarded by `status='in_progress'`; immutable results
- [x] Result page, section/topic performance, previous-attempt comparison
- [x] Read-only question review with filters (all/correct/incorrect/unanswered/marked)
- [x] Unit tests for every scoring branch; integration test for submission/versioning

**Exit criteria:** submitted attempt cannot be modified, scoring matches fixtures, review
renders the exact snapshot used for scoring. **Verified 2026-12-03.**

### Verification log — 2026-12-03

- `tests/domain/scoringBranches.test.ts` (16 tests) covers all six types, all-or-nothing
  and partial modes, negative marking, malformed/unanswered answers, multiple-choice
  penalties, matching/ordering partial marks, rule resolution, snapshot negative-mark
  overrides, aggregate totals/accuracy/section/topic statistics, duplicate-tag dedupe,
  negative percentages, empty attempts, and `isPassed`.
- `tests/services/resultsFlow.test.ts` (4 tests) covers a mixed six-type submission
  (5/22, 22.73%), persisted section/topic aggregates, immutable result and submitted
  attempt reads, ownership isolation, repository duplicate-submit rejection, repeated
  service submission returning the existing result, abandoned-attempt refusal, and a v1
  attempt/result remaining readable after a v2 import while new attempts use v2.
- `tests/features/resultsHelpers.test.ts` (5 tests) covers review counts and
  all/correct/incorrect/unanswered/marked filtering, plus previous-attempt selection
  (latest earlier submitted attempt on the same test, ignoring in-progress, newer,
  other-test, and malformed-timestamp entries).
- Results UI now exposes the Marked filter/badge and a previous-attempt comparison card
  with percentage-point change and prior accuracy.
- Gates: `npm run typecheck`, `npm run lint`, `npm test` (11 files, 81 tests),
  `npm run build:web`, and `npm run build:desktop` all pass.
- Browser smoke (disposable `127.0.0.1:5173` origin, cleaned afterwards): registered
  `phase4.audit`, imported `sample-general-knowledge`, exercised all six renderers (one
  assertion-reason question deliberately unanswered), marked question 2, and submitted
  manually. Result: 11/16 (68.75%), 5 correct, 2 incorrect, 1 unanswered, 1 marked.
  Review filters returned exactly the matching questions and counts. A second attempt
  scored 2/16 (12.5%); the result page compared it with 68.75%, showing -56.25 percentage
  points and 71.4% previous accuracy. History showed both attempts; reopening the
  submitted attempt URL redirected to its immutable result. The disposable IndexedDB
  payload and local storage were removed, and the deleted account no longer authenticates.
- Open: Playwright E2E still has no config/browsers, so the browser journey was manual.
  Backup/restore and cross-platform packaging remain later phases. *(E2E and packaging were
  completed in Phases 7-8.)*

## Phase 5 — Dashboard, analytics, history

- [x] Real dashboard metrics from persisted results
- [x] Recent attempts, resume interrupted attempts, weak topics
- [x] Recharts score trend, accuracy, distribution, subject performance, time usage
- [x] Analytics page with date/test filters and empty states
- [x] Attempt history with drill-down
- [~] Unit tests for metric aggregation complete; E2E for charts still blocked (manual
      disposable-origin browser journey used instead)

**Exit criteria:** every number and chart traces to database rows; no placeholder data.

- `src/domain/analytics.ts` defines the metric semantics: unweighted average attempt
  percentage, marks-weighted percentage, pooled answer accuracy (unanswered excluded),
  average attempt accuracy, pooled subject/topic accuracy, time per test, score
  distribution, and progression. Topics with no attempted answers are excluded from the
  weak-topic ranking.
- `AttemptRepository.listResultDetails` joins results to the immutable version
  definition (`json_extract(definition_json, '$.title'/'$.subject')`), so later renames
  and archiving cannot relabel historical attempts. `listHistoryPage` performs
  database-side search, status filtering, total counting, and stable
  `started_at DESC, id DESC` pagination; the history page renders 20 rows per page.
- `analyticsService` filters calendar-day ranges in local time, orders results by
  `created_at`/`attempt_id`, returns explicit metric fields, and drops the duplicate test
  library fetch.
- Dashboard gained completed-test/attempt/in-progress counts, weighted score, subject
  performance, quick access, and a version-aware recent list. Analytics gained improvement
  and regression, correct/incorrect/unanswered breakdown, score distribution, and time
  per test. History gained version labels, status badges, search/status filters, and
  pagination.
- `tests/domain/analytics.test.ts` (9 tests) covers empty history, differing max marks,
  unweighted vs weighted vs accuracy semantics, negative marks, duplicate/zero-attempt
  tags, subject pooling, time aggregation, distribution boundaries, and progression
  directions.
- `tests/services/analyticsFlow.test.ts` (7 tests) covers a persisted multi-version flow:
  archived tests retained in history/analytics but excluded from availability, interrupted
  attempts resumable, version-snapshot labels, subject/topic/outcome totals, local date
  filters, deterministic tie ordering over 27 attempts, history search/status/pagination,
  user isolation, and previous-attempt comparison.
- Gates: `npm run typecheck`, `npm run lint`, `npm test` (13 files, 97 tests),
  `npm run build:web`, and `npm run build:desktop` all pass.
- Browser smoke on a disposable `127.0.0.1:5173` origin (`phase5.audit`): imported
  `sample-general-knowledge`, left and resumed an interrupted attempt, submitted 4/16
  (25%, 66.7% accuracy), retook it for 6/16 (37.5%, 100% accuracy), and verified the
  dashboard (31.3% average and weighted, 83.3% pooled accuracy, 1 in-progress), analytics
  (+12.5 points vs previous; all charts, response totals, score bands, subject and time
  sections), history (three rows, in-progress Resume, Review drill-down, search and status
  filters, paging controls), a `2026-12-04` date filter empty state, and archive behavior
  (available tests 0 while all attempts remained readable and the archived in-progress
  attempt still resumed). The disposable IndexedDB was removed afterwards.
- Open: Playwright E2E still has no config/browsers, so the journey was manual. *(Resolved in
  Phase 8.)*

## Phase 6 — Accounts and local leaderboard

- [x] Register/login/logout with PBKDF2-HMAC-SHA256, validation, account isolation
- [x] Passwordless local profiles with optional PINs; password accounts remain supported
- [x] Profile metrics and password change; settings and theme persistence
- [x] Local leaderboard with score/percentage/accuracy/time ranking and filters
- [x] Explicit "local device only" labeling
- [x] Unit/integration tests for hashing, sessions, authorization, isolation, and ranking

**Exit criteria:** two local users cannot see each other's attempts; rankings are correct.

**Verification (2026-12-03):**

- `src/services/authService.ts` verifies the current password before a PBKDF2 password
  change, rejects an unchanged password, and returns a generic duplicate-account message
  so registration does not disclose whether an email exists. Login returns the same
  `Invalid username or password` for unknown identifiers and wrong passwords.
- `TestService` verifies a real local user for import, import history, archive/restore, and
  version-definition export. No administrator role is required; legacy role values remain
  readable for compatibility. Export serializes the immutable stored version and names the
  download from the test/version.
- Profile shows account metadata plus persisted completed tests, total attempts, average
  score, highest score, and answer accuracy. The password form is available to every role
  and does not alter attempts/results.
- Leaderboard ranks one best result per local account. Raw score, accuracy, and completion
  time require a specific test because tests have unrelated content and maximum marks;
  percentage is valid across all tests. Test, subject, and local-calendar-day filters are
  supported, with deterministic tie-breaking by percentage, score, accuracy, time,
  submission time, then attempt id. The page labels rankings as local-device-only.
- `tests/services/phase6.test.ts` covers ordinary local-account provisioning, duplicate
  username/email handling, salted hashes, generic login errors, session lookup, password
  change, real-user validation for import/history/archive/export, immutable export, archive
  retention, per-user attempts/results/history/
  dashboard metrics, percentage/score/accuracy/time ranking, a full tie broken by attempt
  id, empty filtered rankings, and typed authorization errors.
- Updated existing import and analytics integration tests for authenticated-user service
  signatures; the import transaction/foreign-key rollback test still exercises the
  repository directly.
- Gates: `npm run typecheck`, `npm run lint`, `npm test` (16 files, 117 tests),
  `npm run build:web`, and `npm run build:desktop` all pass.
- Browser smoke on disposable `127.0.0.1:5174` (isolated Playwright context; the
  `localhost` IndexedDB was untouched): registered ordinary local profiles, imported a
  two-question JSON from the authenticated library, exported the stored v1 definition,
  archived and restored the test, submitted a blank attempt (0/4),
  verified reload-persisted profile metrics, saw only the student on the local
  leaderboard, changed the password, received the generic invalid-login error for a wrong
  password, and signed in successfully with the new password. The context storage was
  discarded afterwards.
- Open: the scripted Playwright E2E suite and packaging smoke tests are Phase 8/7 work.
  *(Both are complete; see the Phase 7 and Phase 8 sections.)*

## Phase 7 — Platforms and packaging

- [x] PWA manifest, icons, Workbox precache/runtime caching, offline fallback
- [x] Electron main/preload, secure config, better-sqlite3 IPC driver, backup export
- [x] electron-builder NSIS (Windows) and AppImage/deb (Linux)
- [x] Capacitor Android project, native SQLite driver, app lifecycle handling
- [x] Service-worker update flow and install prompt
- [x] Build documentation for Windows, Linux, Android (APK/AAB), PWA deployment
- [x] Smoke tests on available targets; record unavailable toolchains honestly

**Exit criteria:** web build is offline-installable; Electron packages launch and persist;
Android project syncs. APK/AAB is only marked done if actually built.

### Verified 2026-12-03

- **PWA:** `npm run build:web` produces `dist/` with a standalone manifest, separate any and
  maskable 512px icons, and Workbox precache. `scripts/smoke-pwa.mjs` passed 13 checks on a
  disposable Playwright context at `127.0.0.1:4179`: first-account registration, service
  worker control, manifest/icon/installability validation, second-tab rejection by the Web
  Locks single-writer guard, versioned import, answer/index persistence, leave/resume,
  offline reload with IndexedDB data intact, update toast after a changed service worker,
  account/attempt preservation through the update reload, offline submission, result
  rendering, and result survival across a full reload.
- **Windows:** `release/ExamForge-1.0.0-Setup.exe` (~133.5 MB) and `release/win-unpacked/`
  built. The packaged app and the installed NSIS app each passed an 11-check smoke test:
  launch to sign-in, renderer isolation (`nodeIntegration=false`, `contextIsolation=true`,
  `sandbox=true`, `webSecurity=true`), local-account creation, isolated SQLite path, local
  profile role and PBKDF2 hash, versioned import, exam start, manual submission, persisted
  attempts/results/answers, full-restart session restoration, and history visibility.
  Reinstall over the existing installation kept the account and submitted attempt;
  uninstall exited 0, removed the installation, and preserved the isolated user database.
- **Linux:** AppImage and `.deb` built from the WSL2 Kali copy with Node 24.21.0, npm 12.2.0,
  Electron 45.6.0, and `build-essential`: `release/ExamForge-1.0.0.AppImage` (136 MB, SHA-256
  `242c78bf…e3af`) and `release/ExamForge-1.0.0.deb` (110 MB, SHA-256 `97279c0a…7a52`).
  `.deb` metadata reports package/version 1.0.0 with the documented placeholder maintainer
  and homepage. The packaged `linux-unpacked/examforge` main process launched without a
  desktop session, applied migration 1, and created the 10-table schema at
  `~/.config/examforge/examforge.sqlite`; `ELECTRON_RUN_AS_NODE=1` loaded the packaged
  better-sqlite3 N-API binary and executed a query. Interactive window testing remains a
  real-desktop follow-up.
- **Android:** Capacitor 8 project in `android/` with application id `com.examforge.app`,
  compile/target SDK 37, min SDK 26. Native SQLite operations are serialized because the
  Capacitor plugin permits one transaction per connection; this fixed the concurrent
  answer-save/navigation failure. The manifest disables cloud backup and omits `INTERNET`.
  Debug APK passed 11 real-WebView CDP checks on the API 34 emulator: launch to auth,
  local-account registration, import, logical JSON backup written to cache and handed to the
  system share sheet, exam start, answer and index save, force-stop survival, resume at
  question 2, manual submission, result persistence, and native SQLite inspection (admin
  PBKDF2 hash, one immutable version, stored answer, submitted result).
  Signed release APK and AAB built with R8 and a 4096-bit RSA key; `apksigner` verifies the
  v2 signature, signer `CN=ExamForge`. The release APK passed the same 10 UI/backup checks;
  native `run-as` inspection is skipped because release builds are not debuggable (the debug
  run covers it).
- **Toolchain:** portable JDK 21 and Gradle 9.8.2 were used; the system Java 8 installation
  was not changed. Signing credentials live outside the repository at
  `%LOCALAPPDATA%\ExamForgeTools\android-signing.properties` and were never committed.
- **Gates:** `npm run typecheck`, `npm run lint`, `npm test` (14 files, 110 tests),
  `npm run build:web`, and `npm run build:desktop` pass.
- **Limitation:** Android binary backup/restore is unsupported; the app exports a logical
  JSON snapshot through the system share sheet, while logical file restore and fresh-install
  portability remain 1.1 follow-ups. Linux interactive UI testing and a true non-WSL Linux
  runner remain release follow-ups.

Build instructions are recorded in [`BUILD.md`](BUILD.md). Phase commit: `fd307b8`.

## Phase 8 — QA and release

- [x] Full unit suite, integration suite, Playwright E2E journey (18 steps)
- [x] Edge cases: invalid JSON, duplicate ids, zero questions, timer expiry, restart,
      empty submission, negative score, duplicate import, updated test with attempts
- [x] Backup export/reopen and migration-from-old-schema test
- [x] Cross-target checklist (Electron resize/restart, Android lifecycle/back, PWA offline)
- [x] Performance sanity check with 100/500/1,000-question harness (exceeds the 200-question target)
- [x] Final docs: schema, import format, setup, dev, builds, testing, env config
- [x] Tag release and attach artifacts where the environment permits

**Exit criteria:** all critical tests green; no nonfunctional buttons; known issues listed.

### Verified 2026-12-03

- **Unit/integration:** `npm test` passes 15 files / 112 tests, including the new backup
  export/reopen test and a synthetic v2 forward migration that preserves rows written under
  schema v1. `npm run typecheck`, `npm run lint`, `npm run build:web`, and
  `npm run build:desktop` pass.
- **Playwright:** `npm run test:e2e` passes 12 tests against a production preview at
  `127.0.0.1:4173`. `exam-journey.spec.ts` is split into 18 named steps covering admin
  registration, import, all six renderers, reload persistence, keyboard navigation,
  leave/resume, marking, submission (16/16), review filters, history, profile, and
  leaderboard. `auth`, `import`, `exam-expiry`, `leaderboard`, `backup`, and `responsive`
  specs cover the remaining acceptance edges. Every test uses an isolated context.
- **Backup/restore:** settings downloads a valid SQLite file; the unit and E2E tests reopen
  it and read the account, test, version, and question count. In-app restore remains
  intentionally unsupported and is listed below.
- **Platform checklist:** the packaged Windows app passed 12 checks in the final rerun,
  including a live window resize (1086×663 content area) without losing the app. The
  NSIS install/reinstall/uninstall flow was verified in Phase 7 (11 checks at that time);
  the installed build was not reinstalled for the added resize check. The PWA passed 13
  checks including offline reload and update preservation. Android debug passed 11 checks
  including native SQLite, and the release APK passed 10 UI/backup checks including
  force-stop recovery and the back key dismissing the system share sheet (Phase 7).
  Linux packaging, `.deb` metadata, main process, migration 1, and the 10-table schema were
  verified under WSL2; interactive UI remains open.
- **Performance:** `npm run perf:large` passed at 100, 500, and 1,000 questions. Final run
  at 1,000 questions: inspect 20 ms, import 93 ms, start 75 ms, open all 21 ms, save one
  1 ms, submit 26 ms. Raw measurements are written to `test-results/perf-large-tests.json`.
- **Security:** production dependency audit is clean (`npm audit --omit=dev`: 0). Full audit
  reports 14 dev/build-toolchain advisories (1 high `tar`, 9 moderate packaging/PWA
  tooling, 4 low KaTeX 0.16.47 transitive); dispositions and residual risks are documented
  in [`SECURITY.md`](SECURITY.md).
- **Docs:** `README.md`, `CHANGELOG.md`, and [`TESTING.md`](TESTING.md),
  [`SECURITY.md`](SECURITY.md), [`RELEASE.md`](RELEASE.md), plus updated build/architecture
  links. Import format and schema documentation remain in [`IMPORT-FORMAT.md`](IMPORT-FORMAT.md)
  and [`ARCHITECTURE.md`](ARCHITECTURE.md).
- **Release:** tag `v1.0.0` marks commit `ea03809` and is pushed to origin. The GitHub
  release publishes the Windows, Linux, and Android binaries plus SHA-256 checksums at
  <https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.0.0>. The checked-in
  [`RELEASE.md`](RELEASE.md) records paths and hashes; `release/` stays ignored by Git. No
  remote CI is configured.
- **Known gaps:** interactive Linux desktop UI, cross-install Android/browser backup restore, a forced
  persistence-failure test for the timer retry panel, full WCAG 2.2 AA audit, and the
  real-device Markdown/image/zoom matrix.
- Phase commit: `38f163b` (`test(qa): add E2E, backup, migration, and performance coverage`).

## 1.1 milestones (in progress)

### Pause and resume — 2026-12-05

- Schema v3 adds `paused_at` and `paused_seconds`. Pausing flushes the pending answer save,
  freezes the attempt, and hides questions; resuming shifts the deadline forward and continues
  from the same question. Paused time is excluded from the recorded result and expiry only
  evaluates while running.
- Verified: typecheck, lint, 121 Vitest tests, 13 Playwright E2E tests, Android debug APK
  rebuilt. Commit `82b20d0`.

### Bring-your-own-key AI generation — 2026-12-05

- `domain/ai` holds types, a hardened system prompt with escaped `<request>` data, provider
  helpers, and strict output normalisation into `TestDefinition`; `AiService` orchestrates
  provider config, key status, weak-area sourcing, generation, and versioned import.
- `SettingsRepository` uses the existing `app_settings` table (no migration). Keys are stored by
  platform: OS-encrypted `safeStorage` in the Electron main process, device-local storage on
  web/Android; requests use IPC + `net.fetch`, browser `fetch`, or `CapacitorHttp`.
- UI: Generate page with four modes, weak-area summary, validated preview, and import, plus an
  AI provider card in Settings; routes, navigation, CSP `connect-src`, and the Android
  `INTERNET` permission updated.
- Verified: typecheck, lint, 20 Vitest files / 146 tests, 14 Playwright E2E tests including a
  mocked-provider journey that checks the hardened prompt and escaped injection payload, PWA
  build, Android debug build. Commit `7fdf3f4`.
- Known gap: a real third-party provider smoke run on each platform is still manual.

### 1.2.0 release — 2026-12-05

- Version bumped to `1.2.0` in `package.json`, the Android `versionCode` 3 / `versionName`
  1.2.0, and the help result example.
- Artifacts built and hashed: Windows NSIS, Linux AppImage/`.deb`, signed Android APK/AAB,
  PWA zip, and `SHA256SUMS-1.2.0.txt`; exact digests and install notes are in
  [`RELEASE.md`](RELEASE.md), and the annotated `v1.2.0` tag points at this release.
- Verification: typecheck, lint, 20 Vitest files / 146 tests, 14 E2E tests, web/desktop builds,
  Windows packaged smoke (12 checks), Linux packaging under WSL2, Android `assembleRelease`
  `bundleRelease assembleDebug` with APK v2 and AAB signature verification.
- Commit `5cb1905`; annotated tag `v1.2.0` pushed to origin.
- Release tooling fix: the Windows packaged smoke test now scopes the library heading locator
  so a test that appears in both "Your Tests" and "Global Library" no longer triggers a strict
  mode violation.

### 1.2.2 release — 2026-12-22

- Version bumped to `1.2.2` in `package.json`/`package-lock.json`, the Android `versionCode`
  5 / `versionName` 1.2.2, and the help result example.
- Release scope: the cross-device cloud-synced model, hosted GitHub Pages PWA, username test
  discovery, per-profile test deletion (schema v5), leaderboard copy fix, Android shared
  sql.js + IndexedDB engine with cloud snapshots, and refreshed PWA smoke coverage for
  current auth headings and auto-update reload.
- Artifacts built and hashed: Windows NSIS installer, signed Android release APK/AAB, PWA
  archive, and `release/SHA256SUMS-1.2.2.txt`; exact digests, install notes, and known
  limitations are in [`RELEASE.md`](RELEASE.md). Linux AppImage/`.deb` remain at the last
  verified `1.2.0` build.
- Verification: typecheck, lint, 24 Vitest files / 156 tests, 14 Playwright E2E tests, dependency
  audit (0 vulnerabilities), web/Pages/desktop builds, Windows packaged smoke (12 checks),
  Android `assembleRelease bundleRelease` with APK v2 and AAB JAR signature verification plus
  release APK smoke (11 checks), and PWA smoke (12 checks including offline and auto-update
  reloads).
- Commit `chore(release): prepare 1.2.2 release`; annotated tag `v1.2.2` pushed to origin and
  GitHub release published with the Windows, Android, and PWA artifacts.

### Test library exam sections, import-all, and bulk delete (unreleased)

- Removed the redundant Global Library section from the Test library and design preview.
- Added schema v6 (`test_exam_assignment`) adding `tests.exam` with allowed values
  `ASRB Prelims`, `ASRB Mains`, `NET English`, a forward migration test preserving legacy rows,
  and backup migration-name validation.
- Added exam section filters, per-card exam assignment, and exam propagation through shared
  snapshots without altering immutable definitions or content hashes.
- Added one-fetch `CloudSyncService.getUserTests` and `TestService.importMany` for import-all:
  skips tests already imported by the profile, counts invalid shared definitions, and remaps
  conflicting source IDs to deterministic/repeated-safe unique local test IDs.
- Added per-card action menu with Delete test and Select plus long-press multi-select with
  validated atomic bulk deletion. Fixed stale click suppression after a long-press release.
- Verification: `npm run typecheck`, `npm run lint`, `npm test` (25 files / 162 tests), and
  `npm run test:e2e` (16 Chromium tests including mocked-snapshot import-all and long-press
  bulk delete) pass.

### Daily Quiz and paper onboarding (unreleased)

- Schema v7 (`target_paper_preference`) adds constrained `users.target_paper`; onboarding is a
  route guard outside the app shell, new profiles must choose `ASRB Prelims` or `ASRB Mains`,
  and Settings can change the paper later.
- Schema v8 (`daily_quiz_cache`) caches materialized standalone Daily Quiz versions per
  `(quiz_date, paper)` without `test_imports` links, keeping them out of the personal library
  while attempts/results remain normal history. Cloud snapshot restore now re-runs forward
  migrations and backup validation recognizes both new migration names.
- Added strict Daily Quiz payload validation/conversion (`15 GK + 15 English`, +1/−0.25),
  Supabase REST reader, `DailyQuizService` with online validation, immutable revisioning and
  offline exact/latest fallback, Daily Quiz page, navbar tab, Help section, sample payload,
  upload Edge Function/migration, and `docs/DAILY-QUIZ.md` (endpoint, JSON format, ASRB
  Prelims briefs, chatbot system prompt, memory/scheduling guidance).
- Verification: `npm run typecheck`, `npm run lint`, `npm test` (27 files / 178 tests), and
  `npm run test:e2e` (20 Chromium tests including mocked onboarding/Settings and Daily Quiz
  start/resume/submit journeys) pass.
- Known deployment gap: the Supabase project still needs the supplied `daily_quizzes`
  migration and `upload-daily-quiz` Edge Function deployed with `DAILY_QUIZ_UPLOAD_TOKEN`
  before live chatbot uploads work.

## Context and token discipline

1. Load only the skill routed by the task (`AGENTS.md` table). Read `SKILL.md`; open only
   the reference file the task needs.
2. Do not re-read installed third-party skills or the whole manifest.
3. Work one milestone at a time; keep files focused; update this checklist after each
   verified milestone.
4. Prefer a single integration test over many low-value unit tests; test domain logic
   exhaustively because it is cheap.
5. After each milestone: run the narrow test file, then the full suite before committing.

## Git milestones

| Commit | Scope | Gate |
|---|---|---|
| `chore: install and verify project skills` | skills + AGENTS.md | done — `3aa5959` |
| `docs: architecture, plan, and ADRs` | docs only | done — `0804fef` |
| `feat(foundation): scaffold app, design system, database, migrations` | Phase 1 | done — typecheck + tests + PWA/Electron smoke |
| `feat(import): versioned JSON test import and library` | Phase 2 | done — 33 tests + PWA smoke |
| `chore(dev): LAN dev/preview scripts and plain-HTTP crypto` | dev tooling | done — LAN smoke + crypto tests |
| `feat(exam): renderers, palette, timer, autosave, recovery` | Phase 3 | done — 56 tests + browser smoke |
| `feat(scoring): submission, results, review` | Phase 4 | done — 81 tests + browser smoke |
| `feat(analytics): dashboard, analytics, history` | Phase 5 | done — `be00c00`, 97 tests + browser smoke |
| `feat(accounts): local auth, profile, leaderboard` | Phase 6 | done — `b70509c`, 110 tests + browser smoke |
| `build(platforms): PWA, Electron, Capacitor packaging` | Phase 7 | done — `fd307b8`, platform smoke tests |
| `test(qa): E2E coverage and release fixes` | Phase 8 | done — `38f163b`, 112 tests + 12 E2E + platform smoke |
| `feat(profiles): add local profile switching and shared exports` | 1.1 profiles/import/help/export | verified — `2e1759c`, typecheck + lint + focused tests |
| `fix(exam): flush answer saves before submission` | 1.1 audit M2 | verified — `02d9446`, typecheck + lint + focused tests |
| `test(data): update backup evidence for schema v2` | 1.1 migration evidence | verified — `5a1ba58`, backup test + typecheck |
| `feat(backup): add snapshots and validated restore flow` | 1.1 portability, export schema, audit fixes | verified — `e9749e6`, 116 tests + typecheck/lint + web/desktop/Android debug builds |
| `feat(ui): open library and import to every local profile` | 1.1 deferred administration and native verification | verified — `3eb0cbd`, 117 tests + 12 E2E + 11 Android smoke checks |
| `feat(exam): add pause and resume for in-progress attempts` | 1.1 pause/resume | verified — `82b20d0`, schema v3 + 121 Vitest + 13 E2E + typecheck/lint |
| `feat(ai): add bring-your-own-key exam generation` | 1.1 AI generation | verified — `7fdf3f4`, 146 Vitest + 14 E2E + typecheck/lint + web/Android debug builds |
| `chore(release): prepare 1.2.0 release` | 1.2.0 packaging and release docs | verified — `5cb1905`, tag `v1.2.0`, 146 Vitest + 14 E2E + Windows/Linux/Android builds |
| `feat(global-tests): browse and import a user's tests from cloud snapshots` | 1.2.x cloud profile discovery | verified — `f07597c`, `cc14a1e`, live GitHub Pages search → shared test → import check |
| `feat(library): let profiles delete tests while keeping importers' copies` | 1.2.x per-profile test deletion (schema v5) | verified — `433d518`, 153 Vitest tests |
| `fix(cloud-sync): prevent profile deletion snapshots from being revived` | 1.2.x snapshot delete/upload race | verified — `6c93e24`, 156 Vitest tests + live GitHub Pages two-profile delete/keep check |
| `fix(leaderboard): remove local-only warning` | 1.2.x leaderboard copy | verified — `f12bbf0`, typecheck + lint + 156 Vitest tests + Pages build |
| `feat(android): use web database engine and global cloud sync` | Android shared IndexedDB engine + cloud snapshots | verified — `8afce02`, typecheck + lint + 156 Vitest tests + 12 debug / 11 release Android smoke checks + signed release APK/AAB |
| `docs: reposition app as cloud-synced cross-device platform` | 1.2.x copy and hosted model docs | verified — `c7df25b`, typecheck + lint + 156 Vitest + 14 E2E + Pages build |
| `chore(release): prepare 1.2.2 release` | 1.2.2 packaging, smoke script fixes, and release docs | verified — tag `v1.2.2`, 156 Vitest + 14 E2E + Windows/Android/PWA builds and smoke checks |
| `feat(library): add exam sections, import-all, and bulk delete` | library exam metadata, import-all, bulk delete | verified — `e429613`, typecheck + lint + 162 Vitest + 16 E2E + Pages deploy |

## Open decisions / follow-ups

- Android uses the portable JDK 21 at `%LOCALAPPDATA%\ExamForgeTools\jdk-21`; the system
  Java 8 was not modified. `android/` targets SDK 37 with min SDK 26 and builds debug,
  signed release APK, and signed AAB artifacts. The app now uses the web sql.js + IndexedDB
  driver and cloud profile snapshots instead of a separate native SQLite plugin.
- Android exports and restores the portable backup archive through the system share sheet and
  file picker. Profiles created by the older native-SQLite Android build are not imported
  automatically; export from that build first, or restore the cloud profile snapshot.
- Linux packaging was produced and inspected under WSL2 Kali, not on a separate Linux
  desktop. The packaged main process starts and migrates; an interactive window check on a
  real desktop is still required before calling Linux UI support fully verified.
- Windows NSIS was built, installed, reinstalled over itself, smoke-tested, and uninstalled.
- `frame-ancestors` cannot be enforced from a meta CSP; deployment must send it (or
  `X-Frame-Options`) as an HTTP header.
- Multiple browser tabs share one IndexedDB database and there is no cross-tab writer lock;
  concurrent tabs can overwrite newer state (last writer wins). Use one tab per profile when
  state consistency matters.
- Playwright E2E configuration and 14 tests now live in `playwright.config.ts` and
  `tests/e2e/`; the smoke scripts remain the platform-level evidence for packaged Electron
  and Android builds.
- LAN development runs over plain HTTP: service workers/PWA installation and secure-context
  Web Crypto are unavailable, and each origin keeps its own IndexedDB data. Use it only on
  a trusted network; production must serve HTTPS.
- The timer-submit failure/retry panel is covered by the shared submit path and service
  tests, but no browser test forces a persistence failure yet; add fault injection in a
  future QA pass.
- Backup restore is available in-app: Electron stages and integrity-checks a chosen SQLite
  file before replacing the database, and web/Android restore from a validated portable
  archive. Keep an external copy or cloud snapshot for reinstall/device-loss recovery.
- The leaderboard ranks attempt results stored in the current device database. Cloud
  snapshots cover profile portability and username test discovery, not live global rankings.
