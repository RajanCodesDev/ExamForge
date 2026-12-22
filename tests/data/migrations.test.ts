import { describe, expect, it } from 'vitest';
import { migrate } from '@/data/sqlite/migrate';
import { migrations, type Migration } from '@/data/sqlite/migrations';
import { createMemoryDriver } from '../helpers/sqlite';

describe('database migrations', () => {
  it('applies the initial schema once and reports the current version', async () => {
    const driver = await createMemoryDriver();

    const first = await migrate(driver);
    expect(first.appliedVersions).toEqual([1, 2, 3, 4, 5]);
    expect(first.currentVersion).toBe(5);

    const second = await migrate(driver);
    expect(second.appliedVersions).toEqual([]);
    expect(second.currentVersion).toBe(5);

    const applied = await driver.select<{ version: number; name: string }>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(applied).toEqual([
      { version: 1, name: 'initial_schema' },
      { version: 2, name: 'local_profiles_and_attempt_integrity' },
      { version: 3, name: 'attempt_pause_support' },
      { version: 4, name: 'profile_soft_delete' },
      { version: 5, name: 'test_deletion_tombstones' },
    ]);

    const attemptColumns = await driver.select<{ name: string }>(
      'PRAGMA table_info(test_attempts)',
    );
    expect(attemptColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining(['paused_at', 'paused_seconds']),
    );

    const tables = await driver.select<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    const names = tables.map((table) => table.name);
    for (const required of [
      'users',
      'tests',
      'test_versions',
      'test_sections',
      'questions',
      'test_attempts',
      'attempt_answers',
      'attempt_results',
      'test_imports',
      'test_deletions',
      'schema_migrations',
    ]) {
      expect(names).toContain(required);
    }

    await driver.close();
  });

  it('enforces foreign keys and is non-destructive on rerun', async () => {
    const driver = await createMemoryDriver();
    await migrate(driver);

    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('u1', 'first', 'first@example.com', 'hash', 'admin', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );

    await expect(
      driver.execute(
        `INSERT INTO test_attempts
           (id, user_id, test_id, test_version_id, status, started_at, deadline_at,
            duration_seconds, current_question_index, last_activity_at, created_at)
         VALUES ('a1', 'missing-user', 'missing-test', 'missing-version', 'in_progress',
                 '2026-01-01T00:00:00.000Z', '2026-01-01T00:10:00.000Z', 600, 0,
                 '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      ),
    ).rejects.toThrow(/FOREIGN KEY/i);

    await migrate(driver);
    const users = await driver.select<{ count: number }>('SELECT COUNT(*) AS count FROM users');
    expect(users[0]?.count).toBe(1);
    expect(migrations).toHaveLength(5);

    await driver.close();
  });

  it('applies a forward migration without losing rows written under the old schema', async () => {
    const driver = await createMemoryDriver();
    await migrate(driver);

    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('old-user', 'legacy', 'legacy@example.com', 'hash', 'admin',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );

    // The release ships schema v5. This synthetic v6 exercises the production
    // migration runner's forward path, ordering, transaction, and data preservation.
    const versionSix: Migration = {
      version: 6,
      name: 'synthetic_forward_migration',
      statements: ['ALTER TABLE users ADD COLUMN nickname TEXT'],
    };

    const result = await migrate(driver, [...migrations, versionSix]);
    expect(result.appliedVersions).toEqual([6]);
    expect(result.currentVersion).toBe(6);

    const users = await driver.select<{ id: string; username: string; nickname: string | null }>(
      'SELECT id, username, nickname FROM users ORDER BY id',
    );
    expect(users).toEqual([{ id: 'old-user', username: 'legacy', nickname: null }]);

    const applied = await driver.select<{ version: number; name: string }>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(applied).toEqual([
      { version: 1, name: 'initial_schema' },
      { version: 2, name: 'local_profiles_and_attempt_integrity' },
      { version: 3, name: 'attempt_pause_support' },
      { version: 4, name: 'profile_soft_delete' },
      { version: 5, name: 'test_deletion_tombstones' },
      { version: 6, name: 'synthetic_forward_migration' },
    ]);

    await driver.close();
  });
});
