# Security review and threat model

Scope: ExamForge 1.2, a cross-device multi-profile application with cloud-synced profile
snapshots. There is no multi-tenant account service; an embedded Supabase table stores public
per-username database snapshots for cross-device access and test discovery.

## Assets and trust boundaries

| Asset | Why it matters |
|---|---|
| Account credentials and sessions | Profile access and data isolation |
| Imported test definitions | Determine questions, correct answers, and scoring |
| Attempts, answers, and results | Assessment integrity and historical evidence |
| Exported backups | Complete copy of the database |
| Renderer/main IPC | Carries SQL and the backup save dialog in Electron |

Trust boundaries:

1. **Imported JSON → application.** User-supplied content is untrusted input; it is parsed and
   validated before any write.
2. **Renderer → Electron main.** The renderer is sandboxed but still the less-privileged
   process. Every IPC request is checked for sender origin, parameter types, and SQL shape.
3. **Browser/PWA origin → IndexedDB.** Any script running on the origin could read local data,
   so the production CSP and dependency hygiene are part of the boundary.
4. **Android WebView ↔ cloud tables.** The WebView loads bundled assets only and keeps
   the database in IndexedDB. It reaches the embedded Supabase tables over HTTPS for profile
   snapshots, username test discovery, and Daily Quiz downloads, plus the opt-in AI provider.
   OS cloud backup is disabled; the `profile_backups` table is public to anyone holding the
   publishable key, and `daily_quizzes` is public-read for published rows only.
5. **Local device owner → database file.** The owner can read or edit the SQLite file with
   external tools. This is explicitly outside the tamper-proof boundary.

## Authentication and authorization

- Passwords are hashed with PBKDF2-HMAC-SHA256, 600,000 iterations, a 16-byte random salt,
  and a 256-bit derived key. Stored format is versioned; verification is timing-safe.
  Plain-HTTP LAN development falls back to audited `@noble/hashes` with the same parameters.
- Registration validates username/email/password with Zod. Duplicate username and duplicate
  email return specific registration messages; login failures always return
  `Invalid username or password`, whether the account is missing or the password is wrong.
- New accounts are ordinary profiles and are not promoted to administrator. Legacy role
  values remain readable for migration compatibility. Central administrator functionality is
  intentionally deferred.
- Import, import history, archive/restore, and version export call `TestService.requireUser`,
  which verifies that the caller exists. No administrator role is required.
- Sessions store only a user id in `localStorage`. On startup the id is resolved against the
  database; role and identity are never trusted from storage. A missing/invalid user clears
  the session.
- Password change requires the current password, rejects an unchanged password, and stores
  a fresh salted hash.
- Attempt, answer, result, history, profile, and leaderboard reads are scoped by `user_id`.
  Cross-user access is rejected in repositories/services and covered by integration tests.

## Data integrity

- Forward-only migrations run in transactions and record applied versions in
  `schema_migrations`. Startup fails closed if migration fails; it never recreates the
  database.
- Imported versions, their sections/questions, submitted attempts, answers, and results are
  protected by immutability triggers. Archiving sets `archived_at` and never deletes.
- Every attempt snapshots the question, marks, scoring mode, and correct answer used for
  review, so a later test version cannot rewrite history.
- Answers/current index are persisted before the UI reports “All changes stored”; the timer
  derives from a stored deadline. Submission is guarded and idempotent, including expiry.
- Electron enables WAL, foreign keys, and a busy timeout. The web driver serializes writes
  within a tab and flushes inside the transaction; multiple tabs share one IndexedDB database
  without a cross-tab writer lock.
- SQLite backups in Electron use `better-sqlite3`'s online backup API and SHA-256 sidecar
  metadata. Web and Android store automatic snapshots in a dedicated IndexedDB store or
  app-private files and use the system share sheet for user-controlled copies.
- Daily Quiz payloads from the public `daily_quizzes` table are untrusted input: the renderer
  re-validates every row against the strict Zod schema (exact 15 + 15 question counts, unique
  prompts, four unique options, valid answer indexes, allowed paper/date), rejects mismatched
  date/paper rows, and converts only valid payloads into app-owned immutable versions. Invalid
  rows are never cached.
- Daily Quiz writes go only through the `upload-daily-quiz` Supabase Edge Function, which
  requires a constant-time-checked `x-upload-token` secret, validates the payload with a
  mirrored strict schema, and uses the service-role key server-side. The public app has no
  write policy or token; `DAILY_QUIZ_UPLOAD_TOKEN` must stay only in Supabase secrets and the
  automation's secret store. The table exposes only `published = true` rows for reading.

## Electron hardening

`electron/main.ts` and `electron/preload.ts` implement:

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- A narrow preload API; no raw `ipcRenderer` or Node primitives are exposed.
- Permission request/check handlers always deny; webview attachment is blocked.
- New windows are denied; HTTPS links may open in the system browser. In-app navigation is
  restricted to the dev server URL in development and `file://` in production.
- IPC sender-frame URL validation, SQL parameter type validation, and an allowlist that
  accepts data/schema statements the app needs while rejecting `ATTACH`, `PRAGMA`, `VACUUM`,
  `DROP`, `ALTER`, and extension loading.
- Single-instance lock, bounds (`minWidth`/`minHeight`), and a save dialog owned by the main
  process for backups.
- AI provider requests are made in the main process with `net.fetch`; the renderer never
  receives the saved key. IPC validates the request with Zod, requires a trusted sender frame,
  rejects non-HTTPS hosts (except loopback), credentials in the URL, redirects, oversized
  requests/responses, and maps failures to typed errors.
- The AI key is encrypted with `safeStorage` and written to a `0600` file under `userData`;
  it is never stored in SQLite, exports, logs, or backups. If OS encryption is unavailable the
  app refuses to save the key.
- Release packages include only `better-sqlite3` as a runtime dependency; DevTools are opened
  only in development.

These controls are defense in depth. A local user who controls the executable and database
file can still bypass them; the design does not claim DRM or a server-grade trust boundary.

## Web/PWA and content rendering

- Production CSP: `default-src 'self'`; scripts self-hosted with `wasm-unsafe-eval` for
  sql.js; styles allow inline attributes required by Radix/Recharts; `connect-src` allows
  `'self'`, HTTPS, and loopback HTTP so the opt-in AI generator can reach the provider the
  learner configured; `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- Deployment must send `Content-Security-Policy: frame-ancestors 'none'` (or
  `X-Frame-Options: DENY`) as an HTTP header. A meta element cannot enforce frame ancestors.
- Markdown never enables raw HTML (`skipHtml`); links are normalized by `react-markdown` and
  open with `rel="noopener noreferrer"`. Only data/blob images render; external image URLs are
  replaced before the browser can request them. KaTeX runs with its default trust settings, so
  `\href`/HTML trust commands are not enabled.
- No analytics, telemetry, or remote fonts. Network requests are limited to the configured
  cloud backend (profile snapshots, username test discovery, and Daily Quiz downloads) and the
  explicit AI generation call to the learner's configured provider. Workbox caches only
  same-origin assets.
- Service-worker updates show an explicit reload notice; data remains in IndexedDB across the
  update.
- AI output is treated as untrusted input: it is parsed into a narrow draft type, stripped of
  HTML/control characters, given app-owned IDs/marks/scoring, and re-validated with the import
  schema before it can be stored. Markdown rendering then applies the same sanitisation as any
  imported paper.

## Android

- App id `com.examforge.app`; min SDK 26, target/compile SDK 37.
- The manifest declares `INTERNET` for cloud profile snapshots, username test discovery, and
  the opt-in AI generator; `allowBackup=false` and the WebView serves bundled assets.
  `CapacitorHttp` is enabled so provider and Supabase requests use the native network stack.
- The API key is kept in device-local `localStorage` on Android and is not in the SQLite
  database or portable backups. This is weaker than the Electron OS-keyring path; use a scoped,
  revocable key on shared devices.
- Android uses the same sql.js WASM + IndexedDB driver as the PWA. The driver serializes
  writes and flushes the database image to IndexedDB before resolving.
- The embedded cloud table is publicly readable and writable with the bundled publishable key.
  Treat snapshots as discoverable data: do not store secrets in profiles, tests, or notes.
- Release signing uses a keystore and passwords supplied through `EXAMFORGE_*` environment
  variables. The keystore, `key.properties`, and signing properties are outside Git and
  excluded by `android/.gitignore`.
- Release builds are not debuggable; WebView/IndexedDB inspection is a debug-build check.

## Dependency audit (2026-12-03)

Command: `npm audit --omit=dev` → **0 vulnerabilities** in production dependencies.

Full `npm audit` (includes build/test tooling) → **14 advisories**:

| Severity | Package | Context / disposition |
|---|---|---|
| High (1) | `tar` ≤8.0.1 via electron-builder/Capacitor CLI | Build-time archive extraction of trusted, lockfile-pinned packages; not reachable from app input. Upstream fix requires a major toolchain change; tracked for the next toolchain refresh. |
| Moderate (9) | `electron-builder`, `electron-builder-squirrel-windows`, `app-builder-lib`, `dmg-builder`, `@electron/universal`, `minimatch`, `glob`, `vite-plugin-pwa`, `workbox-build` | Build/packaging only; npm's suggested “fix” is a major downgrade/upgrade. No runtime exposure. |
| Low (4) | `katex` 0.16.47 nested under `rehype-katex`/`micromark-extension-math` | Bundled renderer dependency. Advisory concerns prototype pollution bypassing KaTeX trust restrictions; ExamForge disables raw HTML and KaTeX trust, and imported test content is validated before storage. The direct `katex` dependency is 0.19.1; the nested 0.16.47 remains until `rehype-katex` widens its dependency range. |

No `npm audit fix --force` was applied: it would downgrade core build/runtime packages and
invalidate the verified artifact toolchain.

## Residual risks and follow-ups

1. **Device database tampering.** A device owner can edit scores/answers directly. Server-side
   scoring or signed results would be required to prevent this.
2. **Clock changes.** The deadline uses the device clock. A user who controls the clock can
   extend an attempt; server-authoritative time is a future concern.
3. **No at-rest encryption.** Accounts, tests, and results are stored in plain SQLite on the
   device. OS full-disk encryption is the current mitigation.
4. **PWA multiple tabs.** Multiple tabs share one IndexedDB database and there is no
   cross-tab writer lock; concurrent tabs can overwrite newer state (last writer wins). Use
   one tab per profile when state consistency matters.
5. **Content rendering.** Markdown/KaTeX paths are sanitized/limited, but the full WCAG and
   malicious-content matrix (very large images, zoom, complex math) is not exhaustively
   fuzzed.
6. **Portable restore.** Windows SQLite restore is staged and integrity-checked. Android and
   browser restore use the validated portable archive and app-private/IndexedDB snapshots;
   snapshots alone do not survive uninstall, so keep an external copy.
7. **Public cloud snapshots.** The `profile_backups` table is readable and writable by anyone
   with the public key. Snapshot deletion, test deletion tombstones, and username discovery are
   application controls, not a confidentiality boundary; do not treat them as private data.
   Published `daily_quizzes` rows are also public to anyone with the publishable key.
8. **Daily Quiz deployment and content.** The upload function authenticates with a shared
   `x-upload-token` secret; rotating it requires updating both Supabase and every automation.
   The Edge Function uses the service-role key internally, so keep its deployment access
   restricted. The app validates structure but not factual accuracy of uploaded questions.
9. **Linux UI.** Packaging and main-process migrations are verified under WSL2; an interactive
   window check on a real desktop remains.
10. **Placeholder package metadata.** `.deb` maintainer/homepage use `examforge.invalid`;
   replace before public distribution and sign Windows/macOS artifacts with real certificates.

Report a security issue privately to the maintainer; do not include database dumps,
credentials, or personal attempt data in a public report.
