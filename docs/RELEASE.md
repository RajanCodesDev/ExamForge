# ExamForge 1.2.2 release

Release date: 2026-12-22. Version: `1.2.2`. Storage schema: `5`. Import schema:
`schemaVersion: "1.0"`. Result export schema: `1.0`.

ExamForge 1.2.2 is the hosted, cross-device release. Profiles sync through the embedded
Supabase backend so a profile can be opened on another device, and searching a username
discovers the tests that profile imported. Android now uses the same sql.js + IndexedDB
database engine as the hosted PWA. The hosted app is at
[`https://rajancodesdev.github.io/ExamForge/`](https://rajancodesdev.github.io/ExamForge/).
The previous release is
[`v1.2.1`](https://github.com/RajanCodesDev/ExamForge/releases/tag/v1.2.1).

## Assets

All paths are relative to the repository root / release assets:

| Platform | Artifact | SHA-256 |
|---|---|---|
| Windows | `ExamForge-1.2.2-Setup.exe` | `C9282E1AE471DDC753B5BB6EF3C7633EF68098CA86524DFBAB5006F37B58080D` |
| Android | `ExamForge-1.2.2-release.apk` | `72FA98D615C6820A131177E9C2629B4DBC57876E8D312CD8B901AFBBF783ABB1` |
| Android | `ExamForge-1.2.2-release.aab` | `E49F25DB6F3F2749B03A5CCE1F0C8EB5F91AFA7228FE35193AF87E021522537B` |
| PWA | `ExamForge-1.2.2-PWA.zip` | `E559829524FB45DD76C3F1B0D860CD59B90FE3C09879B12FD4FC632BECDEB6A4` |

The complete manifest is `SHA256SUMS-1.2.2.txt`. Linux AppImage/`.deb` packages were last
built and verified for `1.2.0`; no 1.2.2 Linux packages were produced for this release.
Build them on Linux with `npm run package:linux`.

## Highlights

- **Hosted GitHub Pages PWA:** deployed automatically from `main` at
  [`https://rajancodesdev.github.io/ExamForge/`](https://rajancodesdev.github.io/ExamForge/)
  with Workbox precache and an auto-activating service worker. New service workers reload
  installed apps automatically outside an attempt and show a reload notice during an exam.
- **Cloud-synced profiles:** signed-in profiles upload changed SQLite snapshot images to the
  embedded public Supabase `profile_backups` table. The login screen can open a profile by
  username on another device by downloading that snapshot; profile deletion removes the
  cloud copy. The table is readable and writable by anyone holding the embedded publishable
  key, so cloud-backed profiles are not private.
- **Username test discovery:** searching a username in the Test library lists tests present
  in that profile's uploaded snapshot. Opening one imports it into your own library; there
  is no separate Share action.
- **Per-profile test deletion (schema v5):** deleting a test removes it from the deleting
  profile's library and uploaded snapshot. Profiles that already imported it keep their
  copies, immutable versions/attempts/history stay readable, and re-importing clears the
  tombstone.
- **Android shared engine:** the native Capacitor SQLite plugin was removed in favour of the
  same sql.js + IndexedDB driver used by the hosted PWA, with cloud profile snapshots and
  username discovery enabled. The signed build reports `versionCode` 5, `versionName`
  1.2.2, minSdk 26, compile/target SDK 37. Portable backups use the system share sheet.
  Profiles created in the older native-SQLite Android build are not imported automatically:
  export a backup from that build first or load the profile from its cloud snapshot.
- **Positioning and copy:** removed local-first/offline-first and local-profile wording from
  the app UI, metadata, PWA manifest, README, repository description, and docs; removed
  leaderboard local-device warnings; profile creation no longer asks for initials; corrected
  the embedded Supabase project URL and object-shaped cloud error messages.
- **Existing capabilities:** six question renderers, deadline timer with +1 minute extension,
  pause/resume, autosave and one-shot expiry submission, immutable test versions,
  scoring/results/review, analytics/history, leaderboard filters, and bring-your-own-key AI
  generation with four modes, a hardened prompt, and validated preview/import.

## Verification

| Gate | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` | 24 files / 156 tests pass |
| `npm run test:e2e` | 14 Chromium tests pass, including mocked-provider AI generation |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm run build:web`, `npm run build:pages`, `npm run build:desktop` | Pass |
| `npm run package:win` | Pass; NSIS installer generated |
| Windows packaged smoke (`scripts/smoke-electron.mjs`) | 12 checks pass on `ExamForge-1.2.2-Setup.exe`'s unpacked app |
| `npm run cap:sync` | Pass; 3 Capacitor plugins synced |
| Android `assembleRelease bundleRelease` | Pass with release signing |
| Android APK signature (`apksigner verify`) | APK Signature Scheme v2 verified; `versionCode` 5, `versionName` 1.2.2 |
| Android AAB signature (`jarsigner -verify`) | Verified |
| Android release smoke (`scripts/smoke-android.mjs`) | 11 UI/cloud/backup checks pass; IndexedDB inspection skipped as non-debuggable |
| PWA smoke (`scripts/smoke-pwa.mjs`) | 12 checks pass, including offline reload and auto-update reload |
| GitHub Pages deployment | Automated on push to `main` |

## Installation

### Windows

Run `ExamForge-1.2.2-Setup.exe`. The build is not code-signed, so SmartScreen may warn;
verify the checksum before running it.

### Android

Install `ExamForge-1.2.2-release.apk`. It is signed with the local ExamForge release keystore
and verified with APK Signature Scheme v2; `versionCode` 5, `versionName` 1.2.2. The AAB is
the Play-upload format. `INTERNET` is declared for cloud profile snapshots, username test
discovery, and opt-in AI generation.

### PWA

Open [`https://rajancodesdev.github.io/ExamForge/`](https://rajancodesdev.github.io/ExamForge/),
or extract `ExamForge-1.2.2-PWA.zip` and serve it over HTTPS or localhost. Browser builds need
the configured AI provider to allow CORS requests.

### Linux

Linux AppImage/`.deb` packages from `1.2.0` remain in that release; 1.2.2 Linux packages were
not rebuilt. Build on Linux with `npm run package:linux` if needed.

## Known limitations

- Cloud profile snapshots are public to anyone holding the embedded publishable key. Do not
  store sensitive content or rely on cloud snapshots for confidentiality.
- Profiles created by the older native-SQLite Android build must be exported or restored from
  their cloud snapshot; they are not imported automatically.
- Multiple browser tabs share one IndexedDB database and there is no cross-tab writer lock;
  concurrent tabs can overwrite newer state (last writer wins). Use one tab per profile.
- Pausing derives from the persisted deadline, so changing the device clock can extend or
  shorten a paused attempt's remaining time (paused seconds are still excluded from results).
- AI-generated questions can be factually wrong or poorly worded. Structure is validated,
  correctness is not; review every paper before use. Web/Android store the API key in
  device-local storage rather than an OS keyring; use scoped, revocable keys on shared devices.
- Linux AppImage/`.deb` are from 1.2.0; interactive Linux desktop UI testing remains pending.
- GitHub Pages deployment is automated; release publishing and Android signing are manual.
- Source is not a tamper-proof server boundary; device databases can be edited externally,
  and the full WCAG 2.2 AA audit and real-device Markdown/image/zoom matrix remain follow-ups.
