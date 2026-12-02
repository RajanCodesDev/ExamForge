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
- [ ] Scaffold toolchain and verify `npm run typecheck` / `npm test`

**Exit criteria:** the repository has a documented architecture, working toolchain, and
green baseline checks.

## Phase 1 — Foundation and application shell

Milestones:

- [ ] Vite + React + TypeScript project, strict compiler settings
- [ ] Tailwind design tokens, light/dark themes, typography and spacing scale
- [ ] shadcn-style UI primitives (button, input, card, dialog, alert, tabs, select,
      badge, progress, table, toast, dropdown, switch, separator)
- [ ] Responsive app shell, role-aware navigation, route placeholders with real empty
      states (no fake data)
- [ ] `SqlDriver` contract and web sql.js driver with IndexedDB flush
- [ ] Migration runner + `001_initial` schema, foreign keys, indexes, immutability triggers
- [ ] Repository interfaces and initial SQL repositories
- [ ] Vitest + Testing Library configured; first migration/driver tests
- [ ] Loading/error bootstrap screen for DB failure

**Exit criteria:** app boots, creates a migrated SQLite database, shows empty dashboard,
typecheck and unit/integration tests pass.

## Phase 2 — JSON test system and library

- [ ] Zod `schemaVersion: "1.0"` test schema for all six question types
- [ ] Logical validation: duplicate ids, answer references, marks, sections, totals
- [ ] Import preview with errors/warnings and computed statistics
- [ ] Transactional import, SHA-256 content hash, version conflict rules
- [ ] Test library: search, filters, categories, difficulty, archive, version history
- [ ] Test detail page and admin import/import-history screens
- [ ] Two sample test JSON files + import-format documentation
- [ ] Unit tests for schema/logical validation; integration tests for import atomicity

**Exit criteria:** an admin can import a sample test, see it in the library, re-import a
changed version, and no invalid file leaves partial rows.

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
| `chore: install and verify project skills` | skills + AGENTS.md | done |
| `docs: architecture, plan, and ADRs` | docs only | this phase |
| `feat(foundation): scaffold app, design system, database, migrations` | Phase 1 | typecheck + tests |
| `feat(import): versioned JSON test import and library` | Phase 2 | unit + integration |
| `feat(exam): renderers, palette, timer, autosave, recovery` | Phase 3 | unit + integration |
| `feat(scoring): submission, results, review` | Phase 4 | scoring tests |
| `feat(analytics): dashboard, analytics, history` | Phase 5 | metric tests |
| `feat(accounts): local auth, profile, leaderboard` | Phase 6 | auth tests |
| `build(platforms): PWA, Electron, Capacitor packaging` | Phase 7 | available smoke tests |
| `test(qa): E2E coverage and release fixes` | Phase 8 | full suite |

## Open decisions / follow-ups

- Android SDK and JDK 21 are not installed; APK/AAB build is blocked until they are.
- Linux packaging must be produced on Linux (or a Linux CI runner); this Windows host can
  build the Windows NSIS installer only.
- Global leaderboard and server sync are intentionally out of scope for the first release;
  the repository interfaces and UUIDs keep the path open.
