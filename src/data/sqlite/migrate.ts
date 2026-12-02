import type { SqlDriver } from '@/data/driver';
import { migrationStatements, migrations, type Migration } from './migrations';

export interface MigrationResult {
  appliedVersions: number[];
  currentVersion: number;
}

interface AppliedRow {
  version: number;
}

export async function migrate(
  driver: SqlDriver,
  available: readonly Migration[] = migrations,
): Promise<MigrationResult> {
  await driver.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`,
  );

  const applied = await driver.select<AppliedRow>('SELECT version FROM schema_migrations ORDER BY version');
  const appliedVersions = new Set(applied.map((row) => row.version));
  const pending = [...available]
    .filter((migration) => !appliedVersions.has(migration.version))
    .sort((a, b) => a.version - b.version);

  const newlyApplied: number[] = [];
  for (const migration of pending) {
    if (migration.version <= 0) throw new Error(`Invalid migration version ${migration.version}`);
    await driver.transaction(migrationStatements([migration]));
    newlyApplied.push(migration.version);
  }

  const versions = [...appliedVersions, ...newlyApplied].sort((a, b) => a - b);
  return {
    appliedVersions: newlyApplied,
    currentVersion: versions.at(-1) ?? 0,
  };
}

export { migrations };
export type { Migration };
