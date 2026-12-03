# Requirement Checklist

Living checklist derived from the project specification. Update only after verifying.

Status: `[ ]` pending · `[~]` partial · `[x]` verified · `[!]` blocked/unavailable

## Platform

- [~] Windows desktop (runtime + SQLite IPC + `file://` build verified; NSIS installer pending)
- [ ] Linux desktop (AppImage and/or deb)
- [ ] Android (Capacitor, native SQLite, APK, AAB-compatible, offline, lifecycle)
- [x] Installable PWA (manifest, service worker, offline reload verified, responsive shell)
- [x] LAN development access (`dev:lan` / `preview:lan`; plain HTTP, dev only)
- [x] Shared React/TypeScript/Vite codebase

## Architecture

- [x] Modules: UI, library, import/validation, renderers, exam engine, timer, answers,
      scoring, results, analytics, users, leaderboard, DB abstraction, adapters, export
- [x] UI never executes SQL directly
- [x] Repository interfaces, UUIDs, server/PostgreSQL-ready
- [x] No monolithic component

## UI/design

- [x] Design system (type, spacing, color, buttons, cards, dialogs, status, charts, nav)
- [~] Light and dark modes (implemented; only light mode exercised in smoke)
- [~] Responsive and accessible (responsive shell implemented; exam keyboard flow verified,
      full a11y audit pending)
- [x] All 11 required screens implemented and functional

## Dashboard

- [x] Test count, completed, attempts, average, highest, accuracy
- [x] Recent attempts, score trend, subject performance, weak topics (empty and populated
      states verified; unanswered-only topics excluded from weak-topic accuracy)
- [x] Quick access and resume interrupted attempts (resume exercised through dashboard,
      history, and an archived test)
- [x] Every metric from persisted data; no placeholders

## Test management

- [x] Library search/filter/category/subject/difficulty/duration/count/marks/history
      (search plus category/subject/difficulty filters exercised; the remaining fields are
      displayed, and version/attempt history is present)
- [x] Multiple attempts, archive support, no automatic deletion (multiple attempts,
      append-only schema, and archive/retention UI verified; archived attempts remained
      readable and resumable)
- [x] Versioning; updates never alter historical attempts

## JSON system

- [x] Versioned Zod schema with every listed field
- [x] Section/question/option type model and computed statistics
- [x] Six question types (single, multiple, true/false, assertion-reason, match, ordering)
- [~] Plain text, Markdown, math, images, tables, code, Hindi, English, Unicode
      (component tests cover Markdown, GFM tables, KaTeX, highlighted code, Hindi, and a
      data-URI image; real-device image/zoom cases pending)
- [x] Validation: JSON, required fields, duplicate ids, types, answer refs, marks,
      scoring, sections, total marks
- [x] Transactional import; no partial import
- [x] Import flow: select, parse, schema, logical, preview, errors, confirm, import, report
- [x] Sample JSON files and documentation (two samples plus `docs/IMPORT-FORMAT.md`)

## Exam engine

- [x] Header (title, section, timer, user, submit)
- [x] Question area and palette with five states + legend
- [x] Save/Next, Previous, Clear, Mark, Mark+Next, Submit
- [x] Direct navigation, keyboard support, submit confirmation (palette, ArrowLeft/
      ArrowRight, and the manual confirmation dialog verified)

## Timer

- [x] Persisted started_at, deadline_at, duration_seconds, status
- [x] Remaining derived from deadline; survives navigation/refresh/restart
- [x] Resume interrupted exam; auto-submit on expiry; manual submit (refresh,
      tab-close/reopen, manual submit, and one-shot expiry verified)
- [x] No drift; crash-safe independent timer module

## Autosave/recovery

- [x] Immediate persistence of answers, status, current question, mark, visit, timestamps
- [~] Recovery after refresh, desktop/Android restart, crash, shutdown, disconnect
      (refresh, tab close/reopen, and desktop reload verified; hard-crash/Android recovery
      pending)
- [x] React state is never the only persistence

## Database

- [x] SQLite, migrations, repositories
- [x] Entities: users, tests, test_versions, test_sections, questions, test_attempts,
      attempt_answers, attempt_results, user_statistics (view), test_imports
- [x] Foreign keys, UUID ids, indexes, transactional import/submission
- [~] Backup, export, no auto-deletion, immutable attempts, version preservation (backup
      code present; Android binary export unsupported; desktop save dialog not smoke-tested)
- [x] Non-destructive migration mechanism

## Scoring

- [x] Correct/incorrect/unanswered/negative marking
- [x] Multiple-choice, partial credit, all-or-nothing, configurable rules
- [x] Total, max, percentage, counts, accuracy, per-question marks, time taken
- [x] Uses attempt version/snapshot; submitted attempts immutable

## Results/review

- [x] Score, max, percentage, counts, accuracy, time, section/topic breakdown,
      previous-attempt delta
- [~] Charts: score trend, distribution, subject, accuracy, time, weak topics (Recharts
      implemented on analytics; result-page chart coverage pending)
- [x] Review: question, selected, correct, explanation, earned marks, status
- [x] Filters and read-only review (all/correct/incorrect/unanswered/marked verified)

## Analytics

- [x] Totals, average, high/low, accuracy, progression, subjects, weak topics, trends,
      time, historical comparison (multi-attempt smoke: +12.5 points vs previous; explicit
      average, weighted, and pooled-accuracy metrics verified)
- [x] Inspect previous attempts; real data; empty states (date-filter empty state and
      deterministic integration coverage for zero/multiple attempts)

## Accounts

- [x] Create, username, email, password, login, logout, profile, settings (first-admin
      provisioning, profile metrics, password change, theme persistence, and two-user
      isolation verified)
- [x] No plaintext passwords; secure hashing; input validation; isolation (PBKDF2-HMAC-
      SHA256 with per-password salt, generic login/duplicate errors, service-boundary
      authorization, ownership-scoped queries)
- [x] Replaceable with server auth

## Leaderboard

- [x] Rank by score/percentage/accuracy/time; configurable (best result per account;
      raw score/accuracy/time restricted to one test; percentage valid across tests)
- [x] Filter by test/subject/date (local-calendar-day boundaries; deterministic tie-breaks)
- [x] Clearly local-only; no global claims

## Admin/import UI

- [x] Upload, validate, preview test/questions, errors/warnings, import
- [x] Imported list, archive/restore, export, versions, import history (admin enforced in
      `TestService`, not only route guards; export uses the immutable stored version)
- [x] No destructive modification when attempts exist (versions and attempt snapshots are
      immutable; v1 remained readable after a v2 import)

## Future server readiness

- [x] Repository/service abstractions + UUIDs
- [x] No backend implemented prematurely
- [x] Documented REST/PostgreSQL/sync/auth/global-leaderboard path
- [x] Offline operation not coupled to network

## Testing

- [x] Unit: JSON validation, import validation, every scoring branch (all six types,
      negative marking, partial credit, invalid/unanswered), review filters,
      previous-attempt selection, timer, answer persistence, state transitions, versions,
      metric semantics (average vs weighted vs accuracy, topics, subjects, time,
      distribution, progression)
- [x] Integration: migrations, import transaction, attempt creation, autosave, recovery,
      submission, duplicate/abandoned submission, result persistence, ownership isolation,
      historical retrieval, v1 snapshot survival after a v2 import, version-aware
      dashboard/analytics/history, archived retention, paginated history, first-admin
      provisioning, duplicate accounts, generic credential errors, password change,
      service-boundary admin authorization, immutable export, leaderboard metrics/filters/
      tie-breaking, and profile metric persistence
- [ ] E2E: 18-step workflow plus listed edge cases
- [~] All critical tests green (14 files, 110 unit/integration tests pass; E2E and packaging
      smoke still open)

## Deliverables/docs

- [x] Source, architecture, schema, migrations, JSON schema, samples, import docs
- [~] Setup, development, production, Windows/Linux/Android/PWA build docs (LAN dev scripts
      are documented in `AGENTS.md`; production build docs pending)
- [~] Test docs, automated suite, environment config, Git-ready structure (97 tests plus
      `docs/PLAN.md` evidence; a dedicated test guide is pending)
- [x] Docker only where appropriate (not desktop SQLite runtime)
- [~] Phase reports (implemented/decisions/files/tests/results/issues/remaining)
