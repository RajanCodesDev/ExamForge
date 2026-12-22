# ADR 0003 — SQLite repositories with a cloud-sync boundary

- Status: accepted; updated for cloud profile sync
- Date: 2026-12-02
- Updated: 2026-12-22

## Context

Each device keeps a SQLite working copy so the exam engine keeps working offline, while
profiles span devices through the embedded Supabase backend. A full remote/PostgreSQL rewrite
would add operational complexity without replacing the exam model.

## Decision

- UI talks to application services, services talk to repository interfaces, repositories
  talk to SQL. No React component imports a driver or SQL string.
- Synchronizable entities use UUID TEXT ids and ISO-8601 UTC timestamps.
- Test versions have a content hash and full definition JSON, suitable for distribution.
- Auth is isolated behind an auth service; profile records can move between devices as
  per-username SQLite snapshots.
- Changed snapshots upload while a profile is signed in, and another device can restore a
  profile by username. Username test discovery reads tests from those public snapshots.
- The leaderboard ranks attempts stored in the current device database; no live global
  ranking is claimed.

## Consequences

- `profile_backups` is public to anyone holding the publishable key; snapshots are not a
  confidentiality boundary.
- Cloud sync covers profile portability and username test discovery, not live merge or a
  general-purpose outbox; future collaborative/global features can add those behind the same
  service and repository boundaries.
- Device-side constraints (system clock, local database) are documented, not hidden.
- Repository conformance tests give confidence when adding new storage or sync backends.
