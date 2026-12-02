# ADR 0003 — Local-first repositories with a server-ready boundary

- Status: accepted
- Date: 2026-12-02

## Context

The first release is fully on-device, but a PostgreSQL + REST backend, central accounts,
sync, and a global leaderboard are planned. Building a backend now adds unneeded
operational complexity.

## Decision

- UI talks to application services, services talk to repository interfaces, repositories
  talk to SQL. No React component imports a driver or SQL string.
- Synchronizable entities use UUID TEXT ids and ISO-8601 UTC timestamps.
- Test versions have a content hash and full definition JSON, suitable for distribution.
- Local auth is isolated behind an auth service; server auth can replace its storage.
- The UI labels the leaderboard as local; no global claims are made.

## Consequences

- No sync/outbox is implemented yet; a future migration can add it without changing the
  exam engine.
- Local-only constraints (single device, system clock) are documented, not hidden.
- Repository conformance tests give confidence when adding a remote implementation.
