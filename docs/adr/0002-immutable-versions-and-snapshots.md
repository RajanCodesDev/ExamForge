# ADR 0002 — Immutable test versions and attempt snapshots

- Status: accepted
- Date: 2026-12-02

## Context

Tests can be updated, but historical attempts, scores, and review screens must never
change. Deleting or mutating test rows would corrupt history.

## Decision

- `tests` is a stable identity row with title/archive metadata.
- Each import creates an immutable `test_versions` row (`version`, `content_hash`,
  `definition_json`), plus its sections and questions.
- Importing an existing `(test.id, version)` with a different hash is rejected.
- Starting an attempt copies each question's content, marks, scoring config, and correct
  answer into `attempt_answers.question_snapshot_json`.
- `attempt_results` is unique per attempt and immutable.
- Database triggers reject UPDATE/DELETE on versions, submitted attempts, and results.

## Consequences

- Storage grows with versions and snapshots; acceptable for text-based exams.
- Review and scoring use the snapshot, so they remain correct even if future migrations
  reshape question tables.
- Test updates are additive and safe; archiving only sets a timestamp.
