import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { migrate } from '@/data/sqlite/migrate';
import { createMemoryDriver } from '../helpers/sqlite';

describe('database backup export', () => {
  it('produces a valid SQLite file that reopens with all rows intact', async () => {
    const driver = await createMemoryDriver();
    await migrate(driver);

    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('backup-user', 'backup', 'backup@example.com', 'hash', 'admin',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );

    const bytes = await driver.exportDatabase();
    expect(new TextDecoder().decode(bytes.slice(0, 16))).toBe('SQLite format 3\u0000');

    // Reopening the bytes is the restore path: the exported copy is a normal SQLite
    // database, even though in-app restore is intentionally not implemented in 1.0.0.
    const SQL = await initSqlJs();
    const restored = new SQL.Database(bytes);
    try {
      const rows = restored.exec('SELECT id, username, role FROM users');
      expect(rows[0]?.values).toEqual([['backup-user', 'backup', 'admin']]);

      const versions = restored.exec('SELECT version, name FROM schema_migrations ORDER BY version');
      expect(versions[0]?.values).toEqual([
        [1, 'initial_schema'],
        [2, 'local_profiles_and_attempt_integrity'],
        [3, 'attempt_pause_support'],
        [4, 'profile_soft_delete'],
        [5, 'test_deletion_tombstones'],
        [6, 'test_exam_assignment'],
        [7, 'target_paper_preference'],
        [8, 'daily_quiz_cache'],
      ]);
    } finally {
      restored.close();
      await driver.close();
    }
  });

  it('restores a validated SQLite image without losing the existing schema', async () => {
    const driver = await createMemoryDriver();
    await migrate(driver);
    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('restore-user', 'restore', 'restore@example.com', 'hash', 'student',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );
    const snapshot = await driver.exportDatabase();
    await driver.execute(
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES ('extra-user', 'extra', 'extra@example.com', 'hash', 'student',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    );

    await driver.restoreDatabase?.(snapshot);
    const users = await driver.select<{ id: string }>('SELECT id FROM users ORDER BY id');
    expect(users).toEqual([{ id: 'restore-user' }]);
    await driver.close();
  });
});
