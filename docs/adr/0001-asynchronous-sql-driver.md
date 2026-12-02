# ADR 0001 — Asynchronous SQL driver with per-platform adapters

- Status: accepted
- Date: 2026-12-02

## Context

Desktop uses `better-sqlite3` (synchronous, main process), PWA needs a WASM SQLite
(sql.js), and Android uses the Capacitor SQLite plugin (asynchronous). Repositories must
not be rewritten three times, and UI must never import SQL.

## Decision

All data access goes through one asynchronous `SqlDriver` contract:

```
execute(sql, params) -> ExecResult
select<T>(sql, params) -> T[]
transaction(statements) -> ExecResult[]
export() -> Uint8Array
close()
```

Repositories depend on this interface. Multi-statement writes use `transaction`, which
is atomic on every adapter. Platform factories select the adapter; the domain and UI are
unaware of the engine.

## Consequences

- Small overhead wrapping sync drivers in promises.
- Transactions must be expressible as prepared statements; read-then-write logic moves
  into application services before the transaction or uses guarded SQL.
- Native adapters can be conformance-tested against the same repository suite.
- A future REST repository can implement the same interfaces without touching the exam
  engine.
