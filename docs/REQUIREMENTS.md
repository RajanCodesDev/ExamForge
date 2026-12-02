# Requirement Checklist

Living checklist derived from the project specification. Update only after verifying.

Status: `[ ]` pending · `[~]` partial · `[x]` verified · `[!]` blocked/unavailable

## Platform

- [ ] Windows desktop (Electron, SQLite, native window, offline, secure config, installer)
- [ ] Linux desktop (AppImage and/or deb)
- [ ] Android (Capacitor, native SQLite, APK, AAB-compatible, offline, lifecycle)
- [ ] Installable PWA (manifest, service worker, offline, responsive)
- [ ] Shared React/TypeScript/Vite codebase

## Architecture

- [ ] Modules: UI, library, import/validation, renderers, exam engine, timer, answers,
      scoring, results, analytics, users, leaderboard, DB abstraction, adapters, export
- [ ] UI never executes SQL directly
- [ ] Repository interfaces, UUIDs, server/PostgreSQL-ready
- [ ] No monolithic component

## UI/design

- [ ] Design system (type, spacing, color, buttons, cards, dialogs, status, charts, nav)
- [ ] Light and dark modes
- [ ] Responsive and accessible
- [ ] All 11 required screens implemented and functional

## Dashboard

- [ ] Test count, completed, attempts, average, highest, accuracy
- [ ] Recent attempts, score trend, subject performance, weak topics
- [ ] Quick access and resume interrupted attempts
- [ ] Every metric from persisted data; no placeholders

## Test management

- [ ] Library search/filter/category/subject/difficulty/duration/count/marks/history
- [ ] Multiple attempts, archive support, no automatic deletion
- [ ] Versioning; updates never alter historical attempts

## JSON system

- [ ] Versioned Zod schema with every listed field
- [ ] Section/question/option type model and computed statistics
- [ ] Six question types (single, multiple, true/false, assertion-reason, match, ordering)
- [ ] Plain text, Markdown, math, images, tables, code, Hindi, English, Unicode
- [ ] Validation: JSON, required fields, duplicate ids, types, answer refs, marks,
      scoring, sections, total marks
- [ ] Transactional import; no partial import
- [ ] Import flow: select, parse, schema, logical, preview, errors, confirm, import, report
- [ ] Sample JSON files and documentation

## Exam engine

- [ ] Header (title, section, timer, user, submit)
- [ ] Question area and palette with five states + legend
- [ ] Save/Next, Previous, Clear, Mark, Mark+Next, Submit
- [ ] Direct navigation, keyboard support, submit confirmation

## Timer

- [ ] Persisted started_at, deadline_at, duration_seconds, status
- [ ] Remaining derived from deadline; survives navigation/refresh/restart
- [ ] Resume interrupted exam; auto-submit on expiry; manual submit
- [ ] No drift; crash-safe independent timer module

## Autosave/recovery

- [ ] Immediate persistence of answers, status, current question, mark, visit, timestamps
- [ ] Recovery after refresh, desktop/Android restart, crash, shutdown, disconnect
- [ ] React state is never the only persistence

## Database

- [ ] SQLite, migrations, repositories
- [ ] Entities: users, tests, test_versions, test_sections, questions, test_attempts,
      attempt_answers, attempt_results, user_statistics, test_imports
- [ ] Foreign keys, UUID ids, indexes, transactional import/submission
- [ ] Backup, export, no auto-deletion, immutable attempts, version preservation
- [ ] Non-destructive migration mechanism

## Scoring

- [ ] Correct/incorrect/unanswered/negative marking
- [ ] Multiple-choice, partial credit, all-or-nothing, configurable rules
- [ ] Total, max, percentage, counts, accuracy, per-question marks, time taken
- [ ] Uses attempt version/snapshot; submitted attempts immutable

## Results/review

- [ ] Score, max, percentage, counts, accuracy, time, section/topic comparison
- [ ] Charts: score trend, distribution, subject, accuracy, time, weak topics
- [ ] Review: question, selected, correct, explanation, earned marks, status
- [ ] Filters and read-only review

## Analytics

- [ ] Totals, average, high/low, accuracy, progression, subjects, weak topics, trends,
      time, historical comparison
- [ ] Inspect previous attempts; real data; empty states

## Accounts

- [ ] Create, username, email, password, login, logout, profile, settings
- [ ] No plaintext passwords; secure hashing; input validation; isolation
- [ ] Replaceable with server auth

## Leaderboard

- [ ] Rank by score/percentage/accuracy/time; configurable
- [ ] Filter by test/subject/date
- [ ] Clearly local-only; no global claims

## Admin/import UI

- [ ] Upload, validate, preview test/questions, errors/warnings, import
- [ ] Imported list, archive, export, versions, import history
- [ ] No destructive modification when attempts exist

## Future server readiness

- [ ] Repository/service abstractions + UUIDs
- [ ] No backend implemented prematurely
- [ ] Documented REST/PostgreSQL/sync/auth/global-leaderboard path
- [ ] Offline operation not coupled to network

## Testing

- [ ] Unit: JSON validation, import validation, scoring, negative marking, multiple
      answers, timer, answer persistence, state transitions, results, versions
- [ ] Integration: migrations, import transaction, attempt creation, autosave, recovery,
      submission, result persistence, historical retrieval
- [ ] E2E: 18-step workflow plus listed edge cases
- [ ] All critical tests green

## Deliverables/docs

- [ ] Source, architecture, schema, migrations, JSON schema, samples, import docs
- [ ] Setup, development, production, Windows/Linux/Android/PWA build docs
- [ ] Test docs, automated suite, environment config, Git-ready structure
- [ ] Docker only where appropriate (not desktop SQLite runtime)
- [ ] Phase reports (implemented/decisions/files/tests/results/issues/remaining)
