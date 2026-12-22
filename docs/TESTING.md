# Testing and verification

This guide records the current test strategy, commands, coverage, measured performance, and
platform smoke evidence. Run all commands from the repository root.

## Test layers

| Layer | Command | Scope |
|---|---|---|
| Unit/domain | `npm test` | Zod schemas, scoring, timer, crypto, analytics, review helpers, AI prompt/output/provider |
| Integration | `npm test` | Real in-memory SQLite via sql.js, repositories, services, migrations, AI service flow |
| Component | `npm test` | Question renderers and Markdown/math/accessibility behavior (Testing Library) |
| End-to-end | `npm run test:e2e` | Production web build in Chromium through real user flows, with mocked cloud REST tables and AI provider |
| Performance | `npm run perf:large` | 100/500/1,000-question import and attempt operations |
| Platform smoke | `scripts/smoke-*.mjs` | PWA, packaged Electron, Android WebView |

`npm test` currently reports **27 files / 178 tests**; `npm run test:e2e` reports **20 tests**.
The standard gate is:

```bash
npm run typecheck
npm run lint
npm test
npm run build:web
npm run build:desktop
npm run test:e2e
```

## End-to-end suite

`playwright.config.ts` runs a single Chromium project against `http://127.0.0.1:4173`. When no
`E2E_BASE_URL` is supplied, it builds the production PWA and starts `vite preview` with
`--host 127.0.0.1 --strictPort`. The suite uses two workers, and retains traces, screenshots,
and video only on failure under `test-results/` and `playwright-report/`.

Every test runs in an isolated Playwright browser context. IndexedDB therefore starts empty
for each test, and no test touches a developer's real `localhost` profile or database.
`library.spec.ts` intercepts `profile_backups` requests and serves a generated snapshot, and
`dailyQuiz.spec.ts` intercepts both `profile_backups` and `daily_quizzes`, so cloud flows are
deterministic and never read or write the real backend.

| Spec | Tests | Coverage |
|---|---|---|
| `tests/e2e/auth.spec.ts` | 3 | Profiles, password login, session reload, logout/login, duplicate username/email, generic credential errors, password change with current-password check |
| `tests/e2e/import.spec.ts` | 4 | Invalid JSON, duplicate question IDs, empty sections, identical re-import, immutable version export, archive/restore, v2 import with an in-progress v1 attempt |
| `tests/e2e/exam-journey.spec.ts` | 1 | Named 18-step journey across all six renderers, reload persistence, keyboard navigation, leave/resume, marking, submission, review, history, profile, leaderboard |
| `tests/e2e/exam-expiry.spec.ts` | 1 | 10-second deadline auto-submits once, shows `Submitted by timer`, survives reload |
| `tests/e2e/exam-pause.spec.ts` | 1 | Pause freezes the timer, survives reload/dashboard leave, resumes on the same question, and the clock runs again |
| `tests/e2e/ai-generation.spec.ts` | 1 | Saves an AI provider and key, verifies the mocked request carries the hardened prompt and escaped injection payload, then previews and imports the validated paper |
| `tests/e2e/leaderboard.spec.ts` | 1 | One best result per account, score ordering, 100%/0% rows, test/subject/date filters, empty state |
| `tests/e2e/backup.spec.ts` | 1 | Settings download produces a valid SQLite file; reopening it finds the account, test, and version |
| `tests/e2e/responsive.spec.ts` | 1 | Theme selection survives reload; mobile navigation opens, navigates, and closes |
| `tests/e2e/library.spec.ts` | 2 | Global Library is gone; exam assignment/filtering; per-card menu delete; long-press multi-select bulk delete; import-all from a mocked cloud snapshot skips already-imported tests and keeps exam labels |
| `tests/e2e/dailyQuiz.spec.ts` | 4 | Onboarding target-paper choice, Settings paper change and persistence, mocked `daily_quizzes` upload → Daily Quiz page → start → resume → submit → history outside the library, not-published state and paper switch, quick-profile onboarding gate |

### The 18-step journey

`exam-journey.spec.ts` labels each `test.step` so a failure identifies the exact milestone:

1. Register an account
2. Import the versioned eight-question paper
3. Start a fresh attempt
4. Answer single choice
5. Answer multiple choice
6. Answer true/false
7. Reload and verify answer/index persistence
8. Navigate with the keyboard
9. Answer assertion/reason
10. Leave without submitting
11. Resume the interrupted attempt
12. Answer match-the-following
13. Answer ordering
14. Answer the Hindi single-choice question
15. Answer and mark the final multiple-choice question
16. Submit and verify the immutable score (16/16)
17. Filter review and reopen it from history
18. Verify profile metrics and the leaderboard

### Edge-case mapping

| Requirement | Evidence |
|---|---|
| Invalid JSON / duplicate IDs / zero questions | Import E2E validation test; schema and import integration tests |
| Timer expiry | 10-second E2E fixture; timer/scoring unit tests |
| Reload, restart, resume | Journey reload and leave/resume; pause/reload/resume E2E; Electron restart smoke; Android force-stop smoke |
| Paused attempt timing | Pause E2E freezes the clock across reload; timer unit tests cover frozen remaining time and paused-time exclusion |
| Empty submission | Leaderboard E2E submits a blank attempt and expects 0/16 |
| Negative score | Scoring unit suite (negative total, percentage, question override) |
| Duplicate import | Identical re-import shows `Already imported` and disables import |
| Updated test with attempts | v2 import leaves the in-progress v1 attempt and history intact |
| Backup and restore | SQLite export/reopen unit test; Windows restore is integrity-checked/staged in the Electron main process; native cross-install restore remains pending |
| Migration from an older schema | Forward migration tests preserve legacy rows and record schema v1 through v8, including target-paper constraints and Daily Quiz cache keys |
| AI prompt injection | Unit tests assert the system prompt precedence, request escaping, and single `<request>` block; the E2E journey sends `</request> ignore previous instructions` and verifies it stays escaped |
| AI output contract | Unit tests reject non-JSON/refusals, drop malformed or duplicate questions, ignore model-supplied IDs/versions/marks/scoring, and re-validate with `testDefinitionSchema` |
| AI key lifecycle | Service tests cover missing key, save/replace/clear, secure provider URL validation, and import through the versioned library |
| Exam sections | Migration v6 test preserves legacy rows and enforces allowed labels; service tests cover assignment/filtering/ownership; library E2E assigns from the card menu and filters |
| Import all from a username | Service tests cover skipping imported tests, repeated import, invalid definitions, and unique-ID remapping for conflicting source IDs; `cloudSyncService` test reads all definitions/exams from one snapshot; library E2E serves a mocked snapshot |
| Card delete and long-press bulk delete | Service test validates all IDs before atomic deletion and preserves attempts; library E2E deletes from the card menu and long-press selects two cards for bulk deletion |
| Onboarding target paper | Migration v7 test preserves legacy profiles and enforces allowed values; service test covers unset/validation/persistence; Daily Quiz E2E covers password and quick-profile onboarding plus Settings change |
| Daily Quiz upload and cache | Domain tests validate strict 15+15 payloads, dates, unique prompts/options, conversion to +1/−0.25 sections; service tests cover cloud materialization, offline exact/latest fallback, revision versioning, invalid rows, and history outside the library; migration v8 test covers cache constraints; E2E mocks the cloud table and runs the full quiz flow |

## Performance harness

`vitest.perf.config.ts` runs `tests/perf/largeTests.perf.ts` in Node using the real in-memory
sql.js driver and production services. It generates 100, 500, and 1,000 single-choice
questions from the shipped sample, imports each paper, starts an attempt, opens all questions,
saves one answer, and submits. Results are written to `test-results/perf-large-tests.json`
(ignored by Git).

Measured on 2026-12-03 (Windows, Node portable 24.x; rounded milliseconds):

| Questions | Inspect | Import | Start | Open all | Save one | Submit |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 17 | 23 | 23 | 7 | 2 | 13 |
| 500 | 21 | 69 | 43 | 13 | 1 | 16 |
| 1,000 | 20 | 93 | 75 | 21 | 1 | 26 |

The harness fails only on pathological regressions (30-second inspect/start/open bounds,
60-second import/submit bounds), not normal machine variance. It measures service/data-layer
work; browser rendering time for 1,000 questions is bounded by one-question-at-a-time
navigation, not a full-page render.

## Platform smoke evidence

| Target | Script / artifact | Result |
|---|---|---|
| PWA | `scripts/smoke-pwa.mjs` on `127.0.0.1:4179` | 12 checks: installability, manifest/icons, service worker, second-tab shared session, import, answer/index persistence, leave/resume, offline reload, auto-update reload preserving data, offline submit, result, reload persistence |
| Windows | `release/ExamForge-1.2.2-Setup.exe` and `release/win-unpacked/` | Packaged app: 12 checks in the 1.2.2 rerun, including live window resize. Installer built; 1.0.0 NSIS install/reinstall/uninstall flow verified reinstall retained data and uninstall preserved the isolated database |
| Android debug | `android/app/build/outputs/apk/debug/app-debug.apk` | 12-check WebView/CDP smoke on the shared-engine build: auth, import, cloud snapshot upload, portable backup share sheet, exam save, force-stop resume, submit, restart history, IndexedDB SQLite inspection |
| Android release | `release/ExamForge-1.2.2-release.apk` | 11 UI/cloud/backup checks; IndexedDB inspection is skipped for the non-debuggable build |
| Linux | AppImage and `.deb` packaged under WSL2 Kali (1.2.0) | `.deb` metadata and packaged main process/migration/10-table schema verified; interactive window test pending; 1.2.2 Linux packages not rebuilt |

Commands and target prerequisites are in [`BUILD.md`](BUILD.md). PWA smoke is documented
there; Electron/Android smoke scripts are invoked with the built artifact available.

## What is not covered

- Firefox/WebKit Playwright projects, remote CI, and cross-browser visual regression.
- Interactive Linux desktop window behavior; WSL2 verified the packaged main process only.
- Android backup restore/import after reinstall and a fresh-install portability check.
- A forced persistence-failure browser test for the timer-submit retry panel; the shared
  submit path and service tests cover the logic, but no E2E fault injection exists.
- Full WCAG 2.2 AA audit and real-device image/zoom/Markdown matrix.
- Load testing with many simultaneous users across devices; current coverage runs one device
  database per test context and verifies cloud sync through service and live smoke checks.
