# Requirement Checklist

Living checklist derived from the project specification. Update only after verifying.

Status: `[ ]` pending · `[~]` partial · `[x]` verified · `[!]` blocked/unavailable

## Platform

- [x] Windows desktop (runtime + SQLite IPC + `file://` build + NSIS installer, installed/reinstalled smoke test)
- [~] Linux desktop (AppImage and `.deb` built; packaged main process/migration verified under WSL2; interactive UI pending)
- [~] Android (Capacitor with the shared sql.js + IndexedDB engine, cloud profile snapshots,
      signed APK/AAB, offline, force-stop lifecycle; 12-check debug and 11-check release
      WebView journeys verified; cross-install restore validation remains)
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
- [x] Light and dark modes (selection and reload persistence exercised in Playwright; light remains the default)
- [~] Responsive and accessible (responsive shell and mobile navigation E2E; exam keyboard flow verified;
      full WCAG 2.2 AA audit pending)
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
- [x] Per-profile test deletion (schema v5): removes the test from the deleting profile's
      library and cloud snapshot; other profiles' imported copies, immutable versions, attempts,
      and history remain; re-importing clears the tombstone
- [x] Exam sections (`ASRB Prelims`, `ASRB Mains`, `NET English`, schema v6): library
      metadata with filter buttons and per-card assignment, propagated through shared snapshots
      without changing test versions or content hashes
- [x] Import all tests from a searched username in one snapshot fetch: skips tests already in
      the current profile's library, counts invalid shared definitions, and remaps conflicting
      source IDs to unique local test IDs
- [x] Per-card Delete test action menu and long-press multi-select with atomic bulk deletion;
      attempts and results remain readable after deletion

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
- [x] Mid-exam pause/resume: answers flushed, deadline frozen across reload/restart,
      paused time excluded from results, paused state shown on the dashboard
- [x] No drift; crash-safe independent timer module

## Autosave/recovery

- [x] Immediate persistence of answers, status, current question, mark, visit, timestamps
- [~] Recovery after refresh, desktop/Android restart, crash, shutdown, disconnect
      (refresh, tab close/reopen, desktop reload/full restart, and Android force-stop verified;
      hard power-loss/crash fault injection still pending)
- [x] React state is never the only persistence

## Database

- [x] SQLite, migrations, repositories
- [x] Entities: users, tests, test_versions, test_sections, questions, test_attempts,
      attempt_answers, attempt_results, user_statistics (view), test_imports
- [x] Foreign keys, UUID ids, indexes, transactional import/submission
- [~] Backup, export, snapshots, immutable attempts, version preservation (web/Electron SQLite
      export reopens with all data; periodic snapshots and Windows staged restore are implemented;
      Android uses the shared portable backup export/restore path; device-level reinstall and
      portable secret-free migration checks remain pending)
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

- [x] Create, username, optional PIN, password login, logout, profile, settings, profile
      deletion (passwordless profile switching, two-user isolation, cloud snapshot restore, and
      profile deletion are implemented)
- [x] No plaintext passwords; secure hashing; input validation; isolation (PBKDF2-HMAC-
      SHA256 with per-password salt, generic login/duplicate errors, service-boundary
      authorization, ownership-scoped queries)
- [x] Replaceable with server auth

## Leaderboard

- [x] Rank by score/percentage/accuracy/time; configurable (best result per account;
      raw score/accuracy/time restricted to one test; percentage valid across tests)
- [x] Filter by test/subject/date (local-calendar-day boundaries; deterministic tie-breaks)
- [x] Rankings derived from recorded attempts; obsolete device-only warning copy removed

## Admin/import UI

- [x] Upload, validate, preview test/questions, errors/warnings, import
- [x] Imported list, archive/restore, export, versions, import history available to every
      authenticated profile; export uses the immutable stored version
- [x] No destructive modification when attempts exist (versions and attempt snapshots are
      immutable; v1 remained readable after a v2 import)

## AI generation (bring your own key)

- [x] Four modes: brand-new exam, weak-area practice from graded history, unit test
      (typed subject + chapter), subject test (typed subject)
- [x] OpenAI-compatible provider config stored in `app_settings`; key stored separately
      (OS-encrypted `safeStorage` on Electron, device-local storage on web/Android) and never
      written to SQLite, exports, or backups
- [x] Hardened system prompt with `<request>` delimiters, escaped learner data, injection
      rules, academic scope, and a strict JSON contract
- [x] Output parsed and normalised into the existing `TestDefinition` schema with app-owned
      IDs/marks/scoring; malformed or duplicate questions dropped with warnings
- [x] Preview before import; import goes through the existing immutable versioned library
- [x] Offline behavior unchanged: requests occur only on explicit generation; failures,
      missing keys, and provider outages leave all existing features usable
- [x] Unit/integration coverage for prompt injection, output validation, provider helpers, key
      lifecycle, weak-area sourcing, and import; mocked-provider Playwright journey
- [~] One real third-party provider smoke run on each platform remains manual (mocked provider
      verified in CI-style E2E; browser builds also depend on provider CORS)

## Daily Quiz and target paper

- [x] Onboarding asks for the target exam paper from the Exam Library sections (including
      admin-created types such as `NET`) and notes it can be changed in Settings; existing
      profiles without a paper are gated until they choose
- [x] Settings target-paper card lists every Exam Library section and updates the profile
      preference; the database accepts any normalized 2–80 character paper name
- [x] Admins can delete an Exam Library category; it is removed from onboarding, Settings,
      and Daily Quiz sections, and dependent catalog entries/labels/target papers are cleaned
- [x] Daily Quiz has a separate section per exam type; each loads one paper per local date
      for that type with +1 correct / −0.25 wrong and a configurable timer; supports legacy
      flat sections or a structured `sections` array with up to 20 custom subjects, 1–100
      questions each (max 200 total), total marks equal to question count, and an Admin
      prompt builder whose JSON schema tracks the selected subjects and counts
- [x] Strict Zod payload validation, immutable version conversion, standalone cache
      (schema v8) excluded from the personal Test library, and reuse of the normal exam
      engine for start/pause/resume/expiry/submit/review/history
- [x] Offline fallback to today's cached copy or the latest downloaded copy for that paper
      with clear notices, and explicit not-published/invalid/offline states
- [x] Changed uploads for the same date/paper create a new immutable version; identical
      retries reuse the cached version
- [x] Documented upload endpoint, payload format, responses, ASRB Prelims source briefs,
      chatbot system prompt, memory/scheduling guidance, and complete sample payload
      (`docs/DAILY-QUIZ.md`, `public/samples/sample-daily-quiz.json`)
- [x] Supabase migration and token-protected Edge Function supplied in `supabase/`
- [~] Live Supabase deployment of `daily_quizzes` and `upload-daily-quiz` with
      `DAILY_QUIZ_UPLOAD_TOKEN` remains an external setup step; live chatbot upload was not
      exercised from this environment

## Future server readiness

- [x] Repository/service abstractions + UUIDs
- [x] Embedded cloud snapshot backend for profile portability and username test discovery;
      repository interfaces remain replaceable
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
       dashboard/analytics/history, archived retention, paginated history, ordinary local-profile
       provisioning, duplicate accounts, generic credential errors, password change,
      any-user import authorization, immutable export, leaderboard metrics/filters/
      tie-breaking, and profile metric persistence
- [x] E2E: 18-step workflow plus listed edge cases (20 Playwright tests: auth, import,
      invalid JSON/duplicate ids/empty paper, re-import, versions, archive/restore, expiry,
      blank submission, pause/resume across reload, mocked-provider AI generation,
      leaderboard, backup/reopen, responsive navigation, library exam/bulk actions, onboarding
      target paper, and mocked-cloud Daily Quiz start/resume/submit/history)
- [x] All critical tests green (27 files / 178 unit/integration tests, 20 E2E tests, PWA 13,
      Windows 12, Android debug 12 / release 11, Linux main-process migration checks)
- [x] Performance sanity: 100/500/1,000-question harness; final 1,000-question run:
      import 93 ms, start 75 ms, open 21 ms, submit 26 ms
- [x] Security/threat-model review and dependency audit (`npm audit --omit=dev`: 0;
      build-toolchain findings and residual risks documented in `docs/SECURITY.md`)

## Deliverables/docs

- [x] Source, architecture, schema, migrations, JSON schema, samples, import docs
- [x] Setup, development, production, Windows/Linux/Android/PWA build docs (`README.md`,
      `docs/BUILD.md`, `docs/RELEASE.md`)
- [x] Test docs, automated suite, environment config, Git-ready structure (`README.md`,
      `docs/TESTING.md`, 178 unit/integration tests, 20 E2E tests, perf harness)
- [x] Docker only where appropriate (not desktop SQLite runtime)
- [x] Phase reports (implemented/decisions/files/tests/results/issues/remaining; see
      `docs/PLAN.md` and `CHANGELOG.md`)
- [x] Published GitHub releases `v1.0.0`, `v1.1.0`, `v1.2.0`, `v1.2.1`, and `v1.2.2` with
      platform artifacts plus SHA-256 checksums (`v1.2.2` ships Windows, signed Android
      APK/AAB, and PWA archives; Linux packages were last built for `v1.2.0`)
      (`https://github.com/RajanCodesDev/ExamForge/releases`)
