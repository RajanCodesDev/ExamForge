# AGENTS.md — Project Guide

This repository is for a React + TypeScript exam/assessment application delivered as an
Electron desktop app, a Capacitor Android app, and a PWA, backed by SQLite via
`better-sqlite3`.

> Status: **Phases 0-8 are verified (2026-12-03); 1.2.2 is released (2026-12-22).**
> Shipped capabilities: foundation, versioned import/library, the exam engine (six renderers,
> keyboard flow, persisted deadline, pause/resume, one-shot expiry submission),
> scoring/submission/results/review, accounts/analytics/history, bring-your-own-key AI
> generation (four modes, hardened prompt, validated import), hosted PWA, cloud-synced
> profiles with username test discovery, per-profile test deletion, shared sql.js + IndexedDB
> database engine on web and Android, and platform packaging. See
> [`docs/PLAN.md`](docs/PLAN.md) for evidence and known limitations (interactive Linux UI,
> Android cross-install restore, full accessibility audit, and PWA multi-tab last-writer-wins).
> Published releases: `v1.0.0`, `v1.1.0`, `v1.2.0`, `v1.2.1`, and `v1.2.2` at
> [`github.com/RajanCodesDev/ExamForge/releases`](https://github.com/RajanCodesDev/ExamForge/releases);
> 1.2.2 artifact digests, install notes, and limitations are in
> [`docs/RELEASE.md`](docs/RELEASE.md).**

## Installed skills (Antigravity)

Skills live in `.agents/skills/<folder>/SKILL.md`, which Antigravity discovers
automatically at workspace scope. Full provenance (repo, commit, license, upstream
path) is in [`.agents/SKILLS-MANIFEST.md`](.agents/SKILLS-MANIFEST.md).

- Before doing non-trivial work, read the `SKILL.md` of the matching skill below.
- Open only the `references/` files the skill tells you to open. Do not bulk-read
  `rules/` or reference trees.
- Prefer the project's own conventions and configuration over any skill when they
  disagree.
- Skills are guidance, not authority to add dependencies or rewrite unrelated code.

## Task → skill routing

| Task | Primary skill | Supporting skills |
|---|---|---|
| Any TypeScript code, `tsconfig`, strictness, generics, unions, error typing | `core-typescript` | — |
| Module boundaries, feature structure, layered architecture, repository/adapter pattern, state tiers | `architecture-and-design` | `api-and-interface-design` |
| React components, hooks, effects, state placement, Suspense, render purity | `react` | `core-typescript` |
| React render/bundle performance, memoization, waterfalls, code splitting | `vercel-react-best-practices` | `performance-optimization` |
| Component API design, compound components, slots, context providers | `vercel-composition-patterns` | `architecture-and-design` |
| Building/reviewing UI, responsive layouts, accessible component construction | `frontend-ui-engineering` | `accessibility-engineering` |
| WCAG 2.2 AA audit, axe-core/pa11y, keyboard and screen-reader issues | `accessibility-engineering` | `frontend-ui-engineering` |
| Electron main/renderer split, IPC, windows, preload, menus | `electron` | `desktop-storage-electron`, `api-and-interface-design` |
| SQLite schema, `better-sqlite3`, migrations, transactions, WAL, secrets/`safeStorage` | `desktop-storage-electron` | `electron`, `engineering-backend-architect` |
| Cross-platform packaging, installers, code signing, Electron fuses | `desktop-packaging-electron-forge` | `electron` |
| Data modeling, indexing, query optimization, API/versioning strategy | `engineering-backend-architect` | `architecture-and-design` |
| Authentication, authorization, threat modeling, OWASP, CSP, secrets, dependency audit | `engineering-security-engineer` | `desktop-storage-electron`, `engineering-backend-architect` |
| Full-stack/feature delivery spanning UI + data layer | `engineering-frontend-developer` | `architecture-and-design`, `engineering-backend-architect` |
| Unit/component/integration tests, Vitest config, mocks, coverage | `vitest-testing` | `e2e-testing` |
| Playwright API details: locators, assertions, fixtures, auth state, debugging | `playwright` | `e2e-testing` |
| E2E suite architecture: page objects, sharding, tags, network mocking, visual regression | `e2e-testing` | `playwright` |
| Zod schemas, inferred types, refinements, discriminated unions | `web-forms-zod-validation` | `core-typescript` |
| Recharts analytics charts, responsive sizing, custom tooltips | `web-dataviz-recharts` | `frontend-ui-engineering` |
| Offline-first data flow, sync queue, tombstones, conflict handling | `web-pwa-offline-first` | `desktop-storage-electron` |
| Service worker lifecycle, caching strategies, update handling, precaching | `web-pwa-service-workers` | `web-pwa-offline-first` |
| API/IPC contract design between modules or processes | `api-and-interface-design` | `architecture-and-design` |

### Deliberate ordering

1. `core-typescript` and `architecture-and-design` establish the baseline.
2. Framework/UI skills (`react`, `frontend-ui-engineering`) shape the implementation.
3. Specialty skills (`desktop-storage-electron`, `web-pwa-offline-first`,
   `web-forms-zod-validation`, `web-dataviz-recharts`) apply to their subsystem.
4. Review skills (`accessibility-engineering`, `performance-optimization`,
   `vercel-react-best-practices`, `engineering-security-engineer`) run before merge.

## Overlap and precedence

These skills overlap by design. Use the narrowest one; do not apply both in full.

| Overlap | Use this | Not this, unless… |
|---|---|---|
| General React vs React performance | `react` for correctness/API; `vercel-react-best-practices` for profiling-driven speed | Neither replaces the other; read both only for perf work |
| React perf vs app-wide perf | `vercel-react-best-practices` for render/bundle; `performance-optimization` for DB queries, caching, load time | Use `performance-optimization` when the bottleneck is outside React |
| Component composition vs architecture | `vercel-composition-patterns` for component APIs; `architecture-and-design` for layers/modules | — |
| UI construction vs frontend persona | `frontend-ui-engineering` for hands-on UI; `engineering-frontend-developer` for end-to-end frontend planning | They overlap; prefer the concrete workflow first |
| Electron framework vs storage vs packaging | `electron` for runtime/IPC; `desktop-storage-electron` for persistence; `desktop-packaging-electron-forge` for builds | Packaging skill assumes Electron Forge; if the project uses electron-builder, follow the project |
| Playwright API vs E2E architecture | `playwright` for API mechanics; `e2e-testing` for suite design | Both are complementary; do not duplicate test-strategy advice |

## Project requirement coverage

| Requirement | Covered by | Status |
|---|---|---|
| React + TypeScript frontend | `react`, `core-typescript` | Covered |
| Electron desktop app | `electron` | Covered |
| SQLite + `better-sqlite3` | `desktop-storage-electron` | Covered |
| Migrations and transactions | `desktop-storage-electron`, `engineering-backend-architect` | Covered |
| Capacitor Android app | — | **Gap — no Capacitor skill installed** |
| Offline-first architecture | `web-pwa-offline-first` | Covered (web/local-first patterns) |
| PWA development | `web-pwa-offline-first`, `web-pwa-service-workers` | Covered |
| Zod schema validation | `web-forms-zod-validation` | Covered |
| Exam engine and state management | `architecture-and-design`, `react` | Covered by general patterns, not exam-specific |
| Reliable timer and autosave | `architecture-and-design`, `react` | **Partial — no dedicated skill** |
| Crash recovery | `desktop-storage-electron` (WAL/transactions) | **Partial — no dedicated skill** |
| Test versioning / historical data integrity | `engineering-backend-architect`, `architecture-and-design` | **Partial — no dedicated skill** |
| Scoring engine | `architecture-and-design`, `core-typescript` | Covered by general patterns, not scoring-specific |
| Authentication and security | `engineering-security-engineer`, `desktop-storage-electron` | Covered |
| BYOK AI exam generation, prompt injection, provider transport | `engineering-security-engineer`, `api-and-interface-design`, `web-forms-zod-validation` | Covered by general patterns; no AI-specific skill |
| Recharts analytics | `web-dataviz-recharts` | Covered |
| Playwright E2E | `playwright`, `e2e-testing` | Covered |
| Vitest unit/integration | `vitest-testing` | Covered |
| Cross-platform packaging | `desktop-packaging-electron-forge`, `electron` | Covered for Electron; Android packaging is a gap |

### Known gaps (reported, not invented)

- `msajja5/agent-skills` is an awesome-list catalog, not a skill repository: it contains
  **no `SKILL.md` files**, and its content has **no Capacitor entry**. Therefore no
  Capacitor, native Android, mobile lifecycle, or mobile SQLite skill was installed from it.
- `finfin/awesome-frontend-skills` is also a catalog with **no `SKILL.md` files**; its
  frontend testing/UI/QA recommendations are already covered by the installed
  `vitest-testing`, `playwright`, `e2e-testing`, `frontend-ui-engineering`,
  `accessibility-engineering`, and `architecture-and-design` skills.
- No installed skill covers Capacitor plugins/native Android, mobile app lifecycle,
  Android packaging/signing, or crash-safe timer design. Treat these as requiring
  project-specific implementation guidance and official Capacitor docs.

## Development workflow

The authoritative plan is [`docs/PLAN.md`](docs/PLAN.md); the requirement checklist is
[`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md); architecture is
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Update the checklist only after a
verification, never to make progress look better.

### Documentation map

| Document | Purpose |
|---|---|
| [`README.md`](README.md) | Setup, commands, data/privacy, release links |
| [`CHANGELOG.md`](CHANGELOG.md) | Release history and user-visible changes |
| [`docs/RELEASE.md`](docs/RELEASE.md) | Published assets, checksums, install notes, limitations |
| [`docs/TESTING.md`](docs/TESTING.md) | Test matrix, E2E, performance, platform smoke evidence |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threat model, controls, dependency-audit disposition |
| [`docs/PLAN.md`](docs/PLAN.md) | Phase checklist and verification evidence |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) | Requirement-by-requirement status |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Modules, schema, exam lifecycle, packaging |
| [`docs/BUILD.md`](docs/BUILD.md) | Windows/Linux/Android/PWA build and smoke instructions |
| [`docs/IMPORT-FORMAT.md`](docs/IMPORT-FORMAT.md) | Versioned test JSON format and validation |

Keep these documents current when behavior, verification, or release state changes.

Work in the eight phases in `docs/PLAN.md`, one milestone at a time:

1. Read the routed skill (one skill, `SKILL.md` only; open a reference only when needed).
2. State the milestone and acceptance criteria.
3. Implement the smallest vertical slice that satisfies it.
4. Run the narrow tests, then `npm run typecheck` and `npm test`.
5. Update `docs/PLAN.md` / `docs/REQUIREMENTS.md`.
6. Commit with a conventional message (see below).
7. Report: implemented, decisions, files, tests run, results, known issues, remaining.

### Context and token discipline

- Never bulk-read `.agents/skills/**` or all reference folders. Use the routing table.
- Don't re-read files you just wrote; rely on the edit result and run a check instead.
- Prefer one integration test over many redundant shallow tests.
- Keep each response focused on one milestone; don't re-derive the whole architecture.
- When a task spans two skills, read the primary skill first; add the supporting skill
  only if the implementation turns on its specific layer.

### Git commit policy

Commit after each **verified** milestone, not after every file. Use:

```
feat(scope): ...      feature milestone
fix(scope): ...       bug fix with a regression test
test(scope): ...      test-only addition
docs: ...             architecture/plan/docs
build(platforms): ... packaging/toolchain
chore: ...            skills/tooling
```

Rules:

- Every commit must pass `npm run typecheck`; run the test suite before feature commits.
- One logical change per commit; do not mix formatting with behavior.
- Never commit `node_modules`, `dist`, `dist-electron`, databases, backups, certificates,
  or secrets.
- Do not rewrite or force-push history.
- Record the milestone commit in `docs/PLAN.md`.
- Verify the tree is clean before tagging; never commit databases, installers, or secrets.

### Release policy

1. Run the gates in [`docs/TESTING.md`](docs/TESTING.md); do not tag a red build.
2. Update [`CHANGELOG.md`](CHANGELOG.md), [`docs/RELEASE.md`](docs/RELEASE.md),
   [`docs/PLAN.md`](docs/PLAN.md), and [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md).
3. Commit, create an annotated `vX.Y.Z` tag, and push both the branch and tag to origin.
4. Publish the Windows installer, Linux AppImage/`.deb`, Android APK/AAB, and
   `SHA256SUMS-X.Y.Z.txt` as a GitHub release; verify the uploaded asset digests.
5. Never move or delete a published tag. Ship corrections as a new version.

## Working rules

1. **Read before edit.** Load the routed skill before changing the subsystem it covers.
2. **Preserve existing configuration.** Do not replace lint/build/test config or files
   unless the task requires it.
3. **Don't install duplicate skills.** The current set is intentionally complete; do not
   add another React/Electron/testing skill without checking this guide first.
4. **Keep data integrity explicit.** Any schema change needs a forward migration, a
   transaction, and a test; historical attempts/scores must remain readable.
5. **Tag test evidence.** For exam/timer/autosave work, add unit tests (Vitest) and an
   E2E journey (Playwright) covering interruption and resume.
6. **Security defaults.** No secrets in JSON or renderer code; use OS-backed encryption;
   validate all IPC and stored input with Zod.
7. **Verify, then report.** Run the project's typecheck, unit tests, and relevant E2E
   tests before claiming completion.

## Useful commands

Prepend the portable Node directory to `PATH` in a fresh PowerShell session:

```powershell
$env:Path="$env:LOCALAPPDATA\nodejs;$env:Path"
```

```bash
npm run typecheck
npm test            # Vitest (20 files, 146 tests currently)
npm run lint
npm run build:web         # PWA build (root base, service worker)
npm run build:desktop     # Electron renderer (relative base) + main/preload
npm run package:win       # Electron NSIS (built, installed, smoke-tested)
npm run test:e2e          # Playwright (14 tests; production preview at 127.0.0.1:4173)
npm run perf:large        # 100/500/1,000-question performance harness
npm run dev:lan           # Vite on 0.0.0.0 for another device on the LAN
npm run preview:lan       # production build + LAN preview
```

LAN mode uses plain HTTP, which is **not a secure context**: service workers/PWA install
and Web Crypto's `subtle`/`randomUUID` are unavailable. The app falls back to
`getRandomValues` and audited `@noble/hashes` for UUIDs, SHA-256, and PBKDF2, but each
origin (`localhost`, `127.0.0.1`, LAN IP) keeps its own IndexedDB database. Use LAN mode
only on a trusted development network; production must serve HTTPS.

If `node_modules/electron/dist/electron.exe` is missing because npm install scripts were
skipped, run `node node_modules/electron/install.js` once.

## Invoking skills manually

In Antigravity, type `/` followed by the skill name (for example `/react`,
`/core-typescript`, `/vercel-react-best-practices`). Folder name and frontmatter
name usually match; the two exceptions are listed in the manifest.
