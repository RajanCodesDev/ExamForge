# ExamForge — Technical Architecture

Status: approved for implementation (Phase 1; 1.1 portability work in progress)
Last updated: 2026-12-22

## 1. Product and constraints

ExamForge is a cross-device objective examination platform for Windows, Linux, Android, and
the hosted/installable PWA. Each device keeps a local SQLite working copy, while per-profile
snapshots sync to an embedded Supabase backend for cross-device access and username test
discovery. The domain and UI stay decoupled from storage so engines or sync backends can evolve
without rewriting the exam engine.

Hard constraints:

- One React + TypeScript codebase for all four targets.
- SQLite on every target, behind one asynchronous driver interface.
- No UI component talks to SQL. UI → application service → repository → SQL driver.
- Imported test versions and submitted attempts are immutable.
- The timer derives from a persisted deadline, never from a counter.
- Every answer mutation is persisted before the UI reports it saved.
- Historical attempts must remain readable after tests are updated or archived.

## 2. Runtime shape

```
┌──────────────────────────────────────────────────────────────┐
│ React SPA (features, design system, Zustand view state)      │
│   features → application services → repository interfaces    │
└───────────────┬──────────────────────────────┬───────────────┘
                │                              │
      ┌─────────▼─────────┐          ┌─────────▼──────────┐
      │ Web / PWA runtime │          │ Electron renderer  │
      │ sql.js + IndexedDB│          │ IPC SQL driver      │
      └───────────────────┘          └─────────┬──────────┘
                                               │ contextBridge
                                     ┌─────────▼──────────┐
                                     │ Electron main      │
                                     │ better-sqlite3     │
                                     │ userData/*.sqlite  │
                                     └────────────────────┘

      ┌─────────────────────────────┐
      │ Capacitor Android runtime   │
      │ sql.js + IndexedDB           │
      └─────────────────────────────┘
```

The repository and application-service layers are shared by every target. Only the SQL
driver and a few platform adapters differ.

## 3. Source layout

```
src/
  app/                 bootstrap, router, providers, guards
  components/ui/       shadcn-style primitives (Radix + CVA)
  components/layout/   app shell, navigation, theme toggle
  domain/              framework-free types, Zod schemas, scoring, timer, question types
  domain/ai/           BYOK types, hardened prompt, output validation, provider helpers
  data/
    driver.ts          SqlDriver + SqlStatement contracts
    sqlite/
      webDriver.ts     sql.js + IndexedDB persistence (web, PWA, Android)
      electronDriver.ts IPC-backed driver
      migrations/      ordered, append-only TS migrations
      migrate.ts       migration runner + schema_migrations
    repositories/      SQL only; no React
  services/            use cases, transactions, orchestration
  stores/              Zustand auth/session/theme view state
  features/            dashboard, library, exam, results, analytics, history,
                       leaderboard, profile, settings, help, ai
  platform/            runtime detection, driver factory, AI transport, Electron bridge types
  lib/                 password hashing, ids, markdown, formatting, errors
electron/              main process, preload, IPC validation
tests/
  unit/                pure domain
  integration/         sql.js driver + repositories + migrations
  e2e/                 Playwright
docs/
samples/tests/
```

Dependency rule: `features → services → data → domain`; `domain` imports nothing from
the other layers. `components/ui` imports only `lib`. No feature imports another
feature's internals; route-level composition lives in `app`.

## 4. Data layer

### 4.1 Driver contract

```ts
interface SqlDriver {
  execute(sql: string, params?: SqlParams): Promise<ExecResult>;
  select<T>(sql: string, params?: SqlParams): Promise<T[]>;
  transaction(statements: SqlStatement[]): Promise<ExecResult[]>;
  export(): Promise<Uint8Array>;
  close(): Promise<void>;
}
```

- `transaction` is all-or-nothing and is the only write path for multi-row operations.
- The interface is async because some drivers cross IPC or WASM boundaries; synchronous
  drivers wrap their results.
- Repositories never hold a driver singleton directly; they receive it by constructor.
- SQL is ordinary SQLite SQL (no platform-specific dialect) so a future PostgreSQL
  repository can replace these implementations behind the same interfaces.

### 4.2 Platform implementations

| Target | Driver | Persistence |
|---|---|---|
| PWA / web | `WebSqliteDriver` (sql.js WASM) | serialized DB bytes in IndexedDB, flushed inside the transaction |
| Electron | `ElectronSqlDriver` (IPC) | `better-sqlite3` file under `app.getPath('userData')` |
| Android | `WebSqliteDriver` (sql.js WASM) | IndexedDB plus embedded cloud profile snapshots |
| Tests | `WebSqliteDriver` with in-memory/no-persist mode | fresh DB per test |

Electron exposes a narrow, validated IPC surface (`db:select`, `db:execute`,
`db:transaction`, `db:export`). The renderer has `nodeIntegration: false`,
`contextIsolation: true`, `sandbox: true`; only the preload bridge is visible.

### 4.3 Migrations

- Append-only ordered migrations (`001_initial`, `002_...`), each with SQL statements.
- `schema_migrations(version, name, applied_at)` records applied versions.
- Runner applies each migration in one transaction, never drops user data.
- Startup fails closed with a visible error if migration fails; it never recreates the DB.
- `PRAGMA foreign_keys = ON` is set on every connection; web and Android run it explicitly.

### 4.4 Schema and integrity rules

UUID TEXT primary keys for synchronizable entities (users, tests, versions, attempts,
answers, results, imports). Questions/sections/options keep source identifiers scoped to
a test version; the version itself is a UUID.

Key tables: `users`, `tests`, `test_versions`, `test_sections`, `questions`,
`test_attempts`, `attempt_answers`, `attempt_results`, `test_imports`,
`daily_quiz_cache`, `schema_migrations`. `user_statistics` is a view derived from results,
not a duplicated table.

Integrity rules enforced in SQL and services:

- `attempt_answers` stores a copy of the question snapshot used at attempt creation.
- `test_versions` rows are insert-only; no UPDATE/DELETE triggers.
- `test_attempts` with `status='submitted'` and `attempt_results` rows are immutable
  (BEFORE UPDATE/DELETE triggers raise).
- Archiving sets `tests.archived_at`; it never deletes. Optional exam-section metadata is
  stored separately in `tests.exam` (schema v6, one of `ASRB Prelims`, `ASRB Mains`,
  `NET English`, or null), so assigning an exam never changes a version's definition or
  content hash.
- Schema v7 (`target_paper_preference`) adds a nullable constrained `users.target_paper`
  (`ASRB Prelims` or `ASRB Mains`). New profiles complete onboarding before reaching the app;
  legacy profiles with null are gated to onboarding on their next sign-in.
- Schema v8 (`daily_quiz_cache`) maps `(quiz_date, paper)` to a materialized standalone
  `test_id`, `test_version_id`, server `revision`, and `fetched_at`. Daily Quiz payloads are
  validated and converted into normal immutable test versions with sections `General
  Knowledge` and `English` (15 single-choice questions each, +1/−0.25), but are not inserted
  into `test_imports`, so they never appear in or get deleted from the personal library.
  Attempts, results, review, and history still reference the immutable version like any other
  paper; a changed upload revision creates a new version while preserving old attempts.
- Test deletion removes only the deleting profile's import links and records tombstones;
  tests, immutable versions, attempts, and results remain readable. Bulk deletion validates
  every selected test and writes one transaction.
- Import writes the version, sections, and questions in one transaction.
- Import and normal library access require an authenticated user, not an administrator
  role. New password accounts are ordinary profiles; legacy role values remain readable.
- Submission writes the attempt status and result in one transaction with a
  `WHERE status='in_progress'` guard; `attempt_results.attempt_id` is unique.
- Pausing writes `test_attempts.paused_at` under the same in-progress guard; the deadline
  is frozen, not rewritten. Resuming conditionally clears it and shifts `deadline_at`
  forward by the pause duration, accumulating whole paused seconds for result time.

## 5. Test format and versioning

- A versioned Zod schema (`schemaVersion: "1.0"`).
- JSON identity: stable `test.id` (string) + integer `version`; internal DB test UUID is
  generated on first import and reused for later versions.
- Import computes SHA-256 of canonical JSON. Re-importing the same hash is a no-op
  warning. Reusing a version number with different content is an error.
- A new version never mutates the previous version; attempts reference the version UUID.
- Every attempt snapshots question content, marks, negative marks, scoring mode, and the
  correct answer into `attempt_answers` so review is independent of later edits.

## 6. Question types and scoring

Six type modules, each exporting: schema, default answer, validation, scoring, renderer
registration, and review formatting.

| Type | Response | Default scoring |
|---|---|---|
| `single_choice` | option id | all-or-nothing + negative marking |
| `multiple_choice` | option id[] | all-or-nothing or partial with wrong-option penalty |
| `true_false` | boolean | all-or-nothing + negative marking |
| `assertion_reason` | option id | all-or-nothing + negative marking |
| `match_the_following` | left→right map | partial per correct pair |
| `ordering` | ordered item id[] | partial per correct position |

Scoring is a pure function over `(questionSnapshot, answer) → marks`. Aggregate scoring
produces total score, max score, percentage, correct/incorrect/unanswered counts,
accuracy, section stats, topic stats, and time taken. Negative scores are preserved.

### Reporting metric semantics

Dashboard and analytics use distinct, documented metrics; they are not interchangeable:

- **Average attempt percentage** — unweighted mean of each attempt's percentage. Every
  submitted attempt counts once, regardless of its maximum marks.
- **Weighted percentage** — pooled marks earned divided by pooled maximum marks. A
  20-mark attempt carries twice the weight of a 10-mark attempt.
- **Answer accuracy** — pooled correct answers divided by pooled correct + incorrect
  answers. Unanswered questions are excluded and reported separately, so leaving a
  question blank does not lower accuracy.
- **Average attempt accuracy** — unweighted mean of the stored per-attempt accuracy,
  shown only as supporting context.
- **Subject/topic accuracy** — pooled counts within the group, using the same
  correct ÷ attempted definition. Topics with no attempted answers have no accuracy and
  are excluded from the weak-topic ranking.
- **Progression** — filtered submitted results ordered by result `created_at` then
  `attempt_id`; deltas are latest-vs-previous and latest-vs-first percentage points.
- **Date filters** — inclusive local calendar days applied to result submission time, so
  a result submitted late in the day is not shifted out of range.
- **Historical labels** — attempt title and subject come from the immutable version
  definition (`test_versions.definition_json`), not the current `tests` row. Renames and
  archives therefore cannot relabel old results.
- **Availability versus history** — archived tests are excluded from the dashboard's
  available-test count, but their results remain in dashboard history, analytics, and
  attempt history, and interrupted attempts remain resumable.

History is queried with `LIMIT`/`OFFSET`, a total count, and database-side search/status
filters. Ordering is `started_at DESC, id DESC` so equal timestamps still page
deterministically. Aggregations are pure domain functions fed by repository result rows;
pages do not execute SQL or recompute per render.

### 4.5 Result exports

Completed attempts are exported as validated `examforge-result` schema `1.0` JSON. The
exporter reads the immutable `AttemptWithContext` and `AttemptResultRecord`, including the
historical question snapshots, never the mutable latest test definition. It includes display
name, historical question content, answers, marks, sections, and correctness while excluding
email, password/PIN hashes, sessions, and internal database fields.

### 4.6 Backup lifecycle

Electron uses SQLite's online backup API while WAL is active. Automatic snapshots run every
15 minutes while the app is active under `Documents/ExamForge/Backups`, with timestamped
names, SHA-256 sidecar metadata, and retention of ten periodic and five daily snapshots.
Windows restore validates the SQLite header and integrity check, creates a recovery snapshot,
stages the replacement, and restarts the app. Android app-private and browser IndexedDB
snapshots are retention copies until explicitly exported; the Android app uses the same
sql.js database and portable-backup restore path as the PWA.

## 7. Exam lifecycle

1. `startAttempt` selects a test version, creates an attempt with `started_at`,
   `deadline_at`, and one `attempt_answers` row per question (snapshot included), in one
   transaction.
2. Every response action calls `saveAnswer`, which upserts the answer and visit/mark flags
   immediately and returns the persisted row.
3. Navigation updates `current_question_index` and marks the target visited.
4. Pause drains the pending answer save, then writes `paused_at` in one guarded update. The
   deadline stays untouched, the UI hides the questions, and the clock shows the remaining
   time frozen at the pause instant. The state is persisted, so a reload or restart reopens
   the paused screen rather than consuming exam time.
5. Resume conditionally clears `paused_at`, shifts `deadline_at` forward by the pause
   duration, and adds the whole paused seconds to `paused_seconds`. The timer then continues
   from the same remaining time.
6. Timer reads `deadline_at`; a 250 ms UI tick only formats the derived value. Expiry is
   only evaluated while the attempt is running, and triggers `submitAttempt('timer')`
   exactly once via a guarded transaction.
7. Recovery loads the in-progress attempt on mount: paused attempts stay paused, while
   expired running attempts auto-submit.
8. Submission computes the result from persisted snapshots, excludes accumulated pause
   time from `time_taken_seconds`, and writes status + result atomically. Submitted
   attempts cannot be updated.

Clock caveat: an offline user can change the device clock. The initial release derives
time from the system clock and records `last_activity_at`; server-authoritative time is
part of the future sync design.

## 8. Authentication and isolation

- App-managed profile accounts only. Passwords are hashed with PBKDF2-HMAC-SHA256 (600,000 iterations,
  16-byte salt, Web Crypto) and stored as `pbkdf2_sha256$iterations$salt$hash`.
- Constant-time comparison; passwords never leave the device or enter logs.
- Session is a local user-id reference in `localStorage`; it is validated against the DB
  at startup. There is no fake token auth. Password changes verify the current password
  and re-hash with a fresh salt; the session itself is unchanged.
- Passwordless profiles use quick sign-in and may have an optional PBKDF2 PIN.
  Existing password accounts remain supported. Import, archive/restore, import history, and
  test export require an authenticated profile but not an administrator role. Central
  administration and server-side permissions are intentionally deferred.
- Every user-owned query takes `userId`; attempts/results are never read across users.
  Registration and login use generic duplicate/credential messages to limit account
  enumeration on a shared device.
- Target paper preference is profile-owned (`users.target_paper`) and validated to `ASRB
  Prelims` or `ASRB Mains`. Onboarding is a route guard outside the app shell; unauthenticated
  visitors are redirected to sign-in and authenticated profiles without a paper are sent to
  onboarding until they choose one. Settings updates the same preference.

## 9. Sync-ready future design

- All IDs are UUIDs; timestamps are ISO-8601 UTC; scores are numeric.
- Repository interfaces hide SQL; a REST/PostgreSQL implementation can be added later.
- Test versions carry a content hash and immutable definition JSON for distribution.
- Attempts/results are append-only and carry device/user ids, ready for upload.
- Writes are not gated on connectivity. Per-username database snapshots sync to the embedded
  Supabase `profile_backups` table for cross-device profile restore and username test
  discovery; a future outbox table can be added by migration without changing the exam engine.
- Daily Quiz papers are published by an external chatbot/automation to the public-read
  `daily_quizzes` table through the token-protected `upload-daily-quiz` Edge Function. The app
  reads the row for today and the profile's target paper, validates it in the renderer, and
  falls back to the exact local cache or latest downloaded paper for that paper when offline.
  The upload contract and generator prompt live in [`DAILY-QUIZ.md`](DAILY-QUIZ.md).
- Live global leaderboards remain a future server concern. The current leaderboard ranks one
  best result per account on the device database and orders by the selected metric.
  Raw score, accuracy, and completion time require a specific test because content and
  maximum marks differ between tests; percentage may rank across tests. Test, subject,
  and local-calendar-day filters are supported, with total deterministic tie-breaking by
  percentage, score, accuracy, time, submission time, then attempt id.

## 10. AI generation (bring your own key)

```
GeneratePage → AiService → AiTransport ── Electron: IPC → main (safeStorage + net.fetch)
                                       ├─ Web: fetch (CORS)          ── provider
                                       └─ Android: CapacitorHttp
             → domain/ai/output.ts (Zod normalise + validate) → TestService.import
```

- **Modes:** `new_exam`, `weak_areas`, `unit_test`, `subject_test`. Weak areas come from the
  existing analytics aggregation (topic name and accuracy only).
- **Provider contract:** any OpenAI-compatible `POST <baseUrl>/chat/completions`; JSON mode is
  requested by default and can be disabled for providers that reject `response_format`.
- **Key storage:** Electron writes an OS-encrypted blob (`safeStorage`) under `userData` and
  exposes only status/set/clear/complete over validated IPC. Web and Android keep the key in
  device-local `localStorage`. The key is never stored in SQLite, test JSON, or backups.
- **Prompt hardening:** a fixed system prompt defines scope, injection resistance, and the JSON
  contract before the request payload, which is serialised, HTML-escaped, and wrapped in
  `<request>` delimiters so learner text cannot close or forge the block.
- **Output validation:** `domain/ai/output.ts` strips fences, rejects refusals and non-JSON,
  enforces the draft shape, then builds an app-owned `TestDefinition` (IDs, sections, marks,
  1 mark/question, no negative marking, shuffle options) and re-validates it with the same
  `testDefinitionSchema` used by import. Duplicates and malformed questions are dropped with
  warnings; the learner previews and confirms before the paper is imported as version 1.
- **Transport limits:** HTTPS (HTTP only on loopback), no URL credentials, no redirects,
  120 s timeout, 2 MB response cap, 160k-character request cap, typed error mapping.
- **Network policy:** CSP `connect-src` allows `'self'`, HTTPS, and loopback HTTP; Android
  declares `INTERNET`; Capacitor HTTP is enabled. Runtime requests are limited to cloud profile
  snapshots, username test discovery, opt-in AI generation, and PWA asset loading.

## 11. UI architecture

- Tailwind design tokens as CSS variables, light/dark via `class` on `html`.
- shadcn-style primitives built on Radix, CVA, and `tailwind-merge`.
- App shell with role-aware navigation; responsive sidebar becomes a sheet on mobile.
- Feature pages own data loading through services; shared async state uses a typed
  `AsyncState<T>` discriminated union with loading/empty/error/success branches.
- Recharts for trend, distribution, subject, and time charts; empty states instead of
  fabricated series.
- Markdown question content: `react-markdown` + GFM + KaTeX + sanitized HTML, syntax
  highlighted code, data-URL/blob images; external image URLs are blocked. No raw HTML from imports.

## 12. Packaging

- **Web/PWA:** Vite build + Workbox service worker (precache app shell, runtime cache
  hashed assets), manifest, icons, offline fallback.
- **Electron:** esbuild bundles main/preload; electron-builder produces NSIS on Windows
  and AppImage/deb on Linux. `better-sqlite3` is unpacked from asar and rebuilt for the
  Electron ABI. Code signing is documented but requires project certificates.
- **Android:** Capacitor with the same sql.js + IndexedDB engine as the web build and cloud
  profile snapshots; `cap sync` copies `dist`. APK/AAB builds require Android SDK + JDK 21,
  which are documented as external prerequisites.
- Docker is used only for optional backend/CI services; it does not wrap the desktop
  SQLite runtime.

## 13. Architecture risks and mitigations

| Risk | Mitigation |
|---|---|
| Two SQLite engines behave differently | One async driver contract + shared integration tests against sql.js; Electron gets its own conformance checks |
| better-sqlite3 ABI mismatch in Electron | Rebuild for Electron during packaging; smoke-test the packaged app before release |
| PWA crash between commit and IndexedDB flush | Flush inside the transaction before resolving; export/backup; avoid concurrent tabs (no cross-tab writer lock) |
| Double auto-submit (timer + manual + second tab) | Conditional UPDATE + unique result + immutable triggers; single-flight in UI |
| Import partially applied | Validation before write; all inserts in one transaction; version/hash constraints |
| Historical data changed by test edits | Insert-only versions + per-attempt question snapshots |
| Markdown/Math XSS | Sanitize generated HTML, disallow raw HTML, restrictive CSP |
| Prompt injection in AI generation | Fixed system prompt + escaped `<request>` data + strict Zod output contract; the model never chooses IDs, marks, scoring, or executable content |
| Generated content is wrong or unsafe | Learner preview and explicit import; questions limited to single-choice/true-false, plain text/Markdown, no HTML/links/remote images |
| AI key exposure | OS-encrypted storage in the Electron main process, device-local storage elsewhere, never in SQLite/backups; URL/key validation; keys never echoed back to the renderer |
| AI provider outage or malformed output | Typed errors leave the app unchanged and offline features fully usable; timeouts and response-size caps |
| Clock tampering offline | Document limitation; persist activity; server time in future sync |
| Android toolchain absent in dev environment | Configure project and document exact SDK/JDK steps; do not claim an APK build without verification |
| Skill context bloat | Load only routed skills; read SKILL.md and targeted references |

## 14. Decisions

See `docs/adr/`:

- 0001 — asynchronous SQL driver + per-platform adapters
- 0002 — immutable test versions and attempt snapshots
- 0003 — SQLite repositories with a cloud-sync boundary
- 0004 — PBKDF2 via Web Crypto for local passwords
