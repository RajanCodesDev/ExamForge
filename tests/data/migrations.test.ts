import { describe, expect, it } from 'vitest';
import { migrate } from '@/data/sqlite/migrate';
import { migrations, type Migration } from '@/data/sqlite/migrations';
import { createMemoryDriver } from '../helpers/sqlite';

describe('database migrations', () => {
  it('applies the initial schema once and reports the current version', async () => {
    const driver = await createMemoryDriver();

    const first = await migrate(driver);
    expect(first.appliedVersions).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(first.currentVersion).toBe(8);

    const second = await migrate(driver);
    expect(second.appliedVersions).toEqual([]);
    expect(second.currentVersion).toBe(8);

    const applied = await driver.select<{ version: number; name: string }>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(applied).toEqual([
      { version: 1, name: 'initial_schema' },
      { version: 2, name: 'local_profiles_and_attempt_integrity' },
      { version: 3, name: 'attempt_pause_support' },
      { version: 4, name: 'profile_soft_delete' },
      { version: 5, name: 'test_deletion_tombstones' },
      { version: 6, name: 'test_exam_assignment' },
      { version: 7, name: 'target_paper_preference' },
      { version: 8, name: 'daily_quiz_cache' },
    ]);

    const attemptColumns = await driver.select<{ name: string }>(
      'PRAGMA table_info(test_attempts)',
    );
    expect(attemptColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining(['paused_at', 'paused_seconds']),
    );

    const testColumns = await driver.select<{ name: string }>('PRAGMA table_info(tests)');
    expect(testColumns.map((column) => column.name)).toContain('exam');

    const userColumns = await driver.select<{ name: string }>('PRAGMA table_info(users)');
    expect(userColumns.map((column) => column.name)).toContain('target_paper');

    const cacheColumns = await driver.select<{ name: string }>(
      'PRAGMA table_info(daily_quiz_cache)',
    );
    expect(cacheColumns.map((column) => column.name)).toEqual([
      'quiz_date',
      'paper',
      'test_id',
      'test_version_id',
      'revision',
      'fetched_at',
    ]);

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
      'daily_quiz_cache',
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
    expect(migrations).toHaveLength(8);

    await driver.close();
  });

  it('adds exam assignment to existing test rows without rewriting their data', async () => {
    const driver = await createMemoryDriver();
    await migrate(driver, migrations.slice(0, 5));

    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('legacy-user', 'legacy', 'legacy@example.com', 'hash', 'student',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );
    await driver.execute(
      `INSERT INTO tests
         (id, source_id, title, description, category, subject, difficulty, tags_json, created_at, updated_at)
       VALUES ('legacy-test', 'legacy-paper', 'Legacy Paper', 'Kept across migration', 'Practice',
               'History', 'medium', '[]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );

    const result = await migrate(driver);
    expect(result.appliedVersions).toEqual([6, 7, 8]);

    const rows = await driver.select<{
      id: string;
      title: string;
      exam: string | null;
    }>('SELECT id, title, exam FROM tests WHERE id = ?', ['legacy-test']);
    expect(rows).toEqual([{ id: 'legacy-test', title: 'Legacy Paper', exam: null }]);

    await driver.execute("UPDATE tests SET exam = 'ASRB Prelims' WHERE id = ?", ['legacy-test']);
    const updated = await driver.select<{ exam: string | null }>(
      'SELECT exam FROM tests WHERE id = ?',
      ['legacy-test'],
    );
    expect(updated[0]?.exam).toBe('ASRB Prelims');

    await expect(
      driver.execute("UPDATE tests SET exam = 'Unknown Exam' WHERE id = ?", ['legacy-test']),
    ).rejects.toThrow(/CHECK constraint/i);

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

    // The release ships schema v8. This synthetic v9 exercises the production
    // migration runner's forward path, ordering, transaction, and data preservation.
    const versionNine: Migration = {
      version: 9,
      name: 'synthetic_forward_migration',
      statements: ['ALTER TABLE users ADD COLUMN nickname TEXT'],
    };

    const result = await migrate(driver, [...migrations, versionNine]);
    expect(result.appliedVersions).toEqual([9]);
    expect(result.currentVersion).toBe(9);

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
      { version: 6, name: 'test_exam_assignment' },
      { version: 7, name: 'target_paper_preference' },
      { version: 8, name: 'daily_quiz_cache' },
      { version: 9, name: 'synthetic_forward_migration' },
    ]);

    await driver.close();
  });

  it('adds target paper preference and the daily quiz cache without rewriting existing users', async () => {
    const driver = await createMemoryDriver();
    await migrate(driver, migrations.slice(0, 6));

    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('legacy-user', 'legacy', 'legacy@example.com', 'hash', 'student',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );

    const result = await migrate(driver);
    expect(result.appliedVersions).toEqual([7, 8]);
    expect(result.currentVersion).toBe(8);

    const users = await driver.select<{ id: string; username: string; targetPaper: string | null }>(
      'SELECT id, username, target_paper AS targetPaper FROM users WHERE id = ?',
      ['legacy-user'],
    );
    expect(users).toEqual([{ id: 'legacy-user', username: 'legacy', targetPaper: null }]);

    await driver.execute("UPDATE users SET target_paper = 'ASRB Prelims' WHERE id = ?", [
      'legacy-user',
    ]);
    await expect(
      driver.execute("UPDATE users SET target_paper = 'NET English' WHERE id = ?", [
        'legacy-user',
      ]),
    ).rejects.toThrow(/CHECK constraint/i);

    await expect(
      driver.execute(
        `INSERT INTO daily_quiz_cache
           (quiz_date, paper, test_id, test_version_id, revision, fetched_at)
         VALUES ('2026-12-22', 'NET English', 'missing-test', 'missing-version', 1,
                 '2026-12-22T00:00:00.000Z')`,
      ),
    ).rejects.toThrow(/CHECK constraint/i);

    await driver.close();
  });
});
