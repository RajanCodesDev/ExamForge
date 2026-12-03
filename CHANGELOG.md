# Changelog

All notable changes to ExamForge are recorded here. This project follows semantic versioning.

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
