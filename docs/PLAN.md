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
- Playwright E2E configuration and the 18-step journey are not written yet.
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

- [ ] Type-based renderer registry for six question types
- [ ] Markdown, GFM tables, KaTeX, images, code highlighting, Unicode/Hindi
- [ ] Exam header, question area, palette with five visual states and legend
- [ ] Save & Next, Previous, Clear, Mark for Review, Review & Next, Submit
- [ ] Keyboard navigation and accessible controls
- [ ] Deadline-based timer engine (pure) + UI display
- [ ] Immediate answer/visit/mark persistence and recovery
- [ ] Auto-submit on expiry, confirmation dialog before manual submit
- [ ] Unit tests for timer/state transitions; integration tests for autosave/recovery

**Exit criteria:** an attempt survives refresh/restart, the timer does not reset, and
expiry submits exactly once.

## Phase 4 — Scoring, submission, results, review

- [ ] Per-question scoring for all types, negative marking, partial credit
- [ ] Aggregate result: totals, percentage, accuracy, section/topic breakdowns, time
- [ ] Atomic submission guarded by `status='in_progress'`; immutable results
- [ ] Result page, section/topic performance, previous-attempt comparison
- [ ] Read-only question review with filters (all/correct/incorrect/unanswered/marked)
- [ ] Unit tests for every scoring branch; integration test for submission/versioning

**Exit criteria:** submitted attempt cannot be modified, scoring matches fixtures, review
renders the exact snapshot used for scoring.

## Phase 5 — Dashboard, analytics, history

- [ ] Real dashboard metrics from persisted results
- [ ] Recent attempts, resume interrupted attempts, weak topics
- [ ] Recharts score trend, accuracy, distribution, subject performance, time usage
- [ ] Analytics page with date/test filters and empty states
- [ ] Attempt history with drill-down
- [ ] Unit tests for metric aggregation; E2E for charts with seeded attempts

**Exit criteria:** every number and chart traces to database rows; no placeholder data.

## Phase 6 — Accounts and local leaderboard

- [ ] Register/login/logout with PBKDF2-HMAC-SHA256, validation, account isolation
- [ ] First user admin, subsequent users students; guarded admin routes
- [ ] Profile and settings; theme persistence
- [ ] Local leaderboard with score/percentage/accuracy/time ranking and filters
- [ ] Explicit "local device only" labeling
- [ ] Unit tests for hashing; integration tests for isolation and leaderboard ranking

**Exit criteria:** two local users cannot see each other's attempts; rankings are correct.

## Phase 7 — Platforms and packaging

- [ ] PWA manifest, icons, Workbox precache/runtime caching, offline fallback
- [ ] Electron main/preload, secure config, better-sqlite3 IPC driver, backup export
- [ ] electron-builder NSIS (Windows) and AppImage/deb (Linux)
- [ ] Capacitor Android project, native SQLite driver, app lifecycle handling
- [ ] Service-worker update flow and install prompt
- [ ] Build documentation for Windows, Linux, Android (APK/AAB), PWA deployment
- [ ] Smoke tests on available targets; record unavailable toolchains honestly

**Exit criteria:** web build is offline-installable; Electron packages launch and persist;
Android project syncs. APK/AAB is only marked done if actually built.

## Phase 8 — QA and release

- [ ] Full unit suite, integration suite, Playwright E2E journey (18 steps)
- [ ] Edge cases: invalid JSON, duplicate ids, zero questions, timer expiry, restart,
      empty submission, negative score, duplicate import, updated test with attempts
- [ ] Backup/restore and migration-from-old-schema test
- [ ] Cross-target manual checklist (desktop resize, Android back/lifecycle, PWA offline)
- [ ] Performance sanity check with 200-question test
- [ ] Final docs: schema, import format, setup, dev, builds, testing, env config
- [ ] Tag release and attach artifacts where the environment permits

**Exit criteria:** all critical tests green; no nonfunctional buttons; known issues listed.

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
| `feat(exam): renderers, palette, timer, autosave, recovery` | Phase 3 | unit + integration |
| `feat(scoring): submission, results, review` | Phase 4 | scoring tests |
| `feat(analytics): dashboard, analytics, history` | Phase 5 | metric tests |
| `feat(accounts): local auth, profile, leaderboard` | Phase 6 | auth tests |
| `build(platforms): PWA, Electron, Capacitor packaging` | Phase 7 | available smoke tests |
| `test(qa): E2E coverage and release fixes` | Phase 8 | full suite |

## Open decisions / follow-ups

- Android SDK and JDK 21 are not installed; APK/AAB build is blocked until they are.
- Capacitor cannot produce a binary SQLite backup yet; Android backup fails with a clear
  error instead of writing an unusable file.
- Linux packaging must be produced on Linux (or a Linux CI runner); this Windows host can
  build the Windows NSIS installer only.
- Windows NSIS packaging has not been run yet; `package:win` now uses `build:desktop` so
  the packaged renderer loads relative assets over `file://`.
- `frame-ancestors` cannot be enforced from a meta CSP; deployment must send it (or
  `X-Frame-Options`) as an HTTP header.
- The PWA stores one whole SQLite image per tab; two open tabs can overwrite each other's
  IndexedDB snapshot. Add cross-tab leadership/coordination during the PWA hardening pass.
- Playwright E2E is installed but not configured; the 18-step journey is Phase 8 work.
- Global leaderboard and server sync are intentionally out of scope for the first release;
  the repository interfaces and UUIDs keep the path open.
