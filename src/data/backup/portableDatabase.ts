import initSqlJs, { type Database as SqlJsDatabase } from 'sql.js';
import type { SqlValue } from '@/data/driver';
import { migrations, migrationStatements } from '@/data/sqlite/migrations';
import {
  KNOWN_MIGRATION_NAMES,
  MAX_DATABASE_BYTES,
  PORTABLE_PASSWORDLESS_MARKER,
  REQUIRED_DATABASE_TABLES,
} from '@/domain/backup/format';
import { BackupError } from '@/domain/backup/errors';

interface SchemaRow {
  type: string;
  name: string;
  sql: string;
}

export interface BackupQueryable {
  select<T>(sql: string, params?: readonly SqlValue[] | undefined): Promise<T[]>;
}

export interface PortableDatabaseSummary {
  schemaVersion: number;
  userCount: number;
  bytes: Uint8Array;
}

export interface PrepareDatabaseOptions {
  maxSchemaVersion: number;
  requiredTables?: readonly string[];
}

export interface DatabaseTableContents {
  name: string;
  columns: string[];
  rows: unknown[][];
}

export interface DatabaseContents {
  tables: DatabaseTableContents[];
  createStatements: string[];
  dropStatements: string[];
}

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function openDatabase(
  SQL: Awaited<ReturnType<typeof initSqlJs>>,
  bytes: Uint8Array,
): SqlJsDatabase {
  try {
    return new SQL.Database(bytes);
  } catch {
    throw new BackupError('The backup does not contain a valid SQLite database', 'backup_invalid_database');
  }
}

function readSingleValue(database: SqlJsDatabase, sql: string): unknown {
  const rows = database.exec(sql);
  return rows[0]?.values[0]?.[0];
}

function tableNames(database: SqlJsDatabase): string[] {
  const rows = database.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  return (rows[0]?.values ?? []).map((row) => String(row[0]));
}

function userColumns(database: SqlJsDatabase): Set<string> {
  const rows = database.exec('PRAGMA table_info(users)');
  return new Set((rows[0]?.values ?? []).map((row) => String(row[1])));
}

function assertIntegrity(database: SqlJsDatabase): void {
  const integrity = readSingleValue(database, 'PRAGMA integrity_check');
  if (integrity !== 'ok') {
    throw new BackupError('The backup database failed SQLite integrity validation', 'backup_invalid_database');
  }
  const foreignKeyRows = database.exec('PRAGMA foreign_key_check');
  if ((foreignKeyRows[0]?.values.length ?? 0) > 0) {
    throw new BackupError('The backup database contains broken foreign-key relationships', 'backup_invalid_database');
  }
}

function assertExamForgeDatabase(database: SqlJsDatabase, requiredTables: readonly string[]): void {
  const names = new Set(tableNames(database));
  const missing = requiredTables.filter((table) => !names.has(table));
  if (missing.length > 0) {
    throw new BackupError(
      `This is not an ExamForge database (missing ${missing.slice(0, 3).join(', ')})`,
      'backup_foreign_database',
    );
  }
  const knownNames = new Set<string>(KNOWN_MIGRATION_NAMES);
  const applied = database.exec('SELECT name FROM schema_migrations');
  const namesApplied = (applied[0]?.values ?? []).map((row) => String(row[0]));
  if (!namesApplied.some((name) => knownNames.has(name))) {
    throw new BackupError('This database has no recognised ExamForge migration history', 'backup_foreign_database');
  }
}

function appliedVersions(database: SqlJsDatabase): number[] {
  const rows = database.exec('SELECT version FROM schema_migrations ORDER BY version');
  return (rows[0]?.values ?? []).map((row) => Number(row[0]));
}

function migrateStagedDatabase(database: SqlJsDatabase, maxSchemaVersion: number): number {
  const applied = new Set(appliedVersions(database));
  const maximumApplied = Math.max(0, ...applied);
  if (maximumApplied > maxSchemaVersion) {
    throw new BackupError(
      `This backup uses database schema ${maximumApplied}, but this app supports up to ${maxSchemaVersion}. Update ExamForge before restoring it.`,
      'backup_schema_too_new',
    );
  }
  const available = migrations.filter((migration) => migration.version <= maxSchemaVersion);
  const pending = available
    .filter((migration) => !applied.has(migration.version))
    .sort((left, right) => left.version - right.version);
  for (const migration of pending) {
    database.run('BEGIN IMMEDIATE');
    try {
      for (const statement of migrationStatements([migration])) {
        database.run(statement.sql, (statement.params ?? []) as never[]);
      }
      database.run('COMMIT');
    } catch {
      try {
        database.run('ROLLBACK');
      } catch {
        // Keep the migration error.
      }
      throw new BackupError(
        `The backup could not be upgraded to schema ${migration.version}`,
        'backup_schema_incompatible',
      );
    }
  }
  return Math.max(maximumApplied, ...pending.map((migration) => migration.version), 0);
}

/**
 * Portable backups remove password and PIN material. Every profile becomes a passwordless
 * local profile so the restored attempts, results, and version history stay reachable.
 * The owner can set a new PIN after restoring.
 */
function stripCredentialSecrets(database: SqlJsDatabase): void {
  const columns = userColumns(database);
  if (columns.has('is_passwordless') && columns.has('pin_hash')) {
    database.run(
      `UPDATE users
          SET password_hash = ?,
              pin_hash = NULL,
              is_passwordless = 1`,
      [PORTABLE_PASSWORDLESS_MARKER],
    );
    return;
  }
  // Schema v1 predates local profiles. The next migration adds `is_passwordless`; the
  // restore path re-runs this function after migrating, so the profile stays reachable.
  database.run('UPDATE users SET password_hash = ?', [PORTABLE_PASSWORDLESS_MARKER]);
}

function createSchemaRows(database: SqlJsDatabase): SchemaRow[] {
  const rows = database.exec(
    `SELECT type, name, sql FROM sqlite_master
      WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'`,
  );
  return (rows[0]?.values ?? []).map((row) => ({
    type: String(row[0]),
    name: String(row[1]),
    sql: String(row[2]),
  }));
}

function creationOrder(type: string): number {
  switch (type) {
    case 'table':
      return 0;
    case 'index':
      return 1;
    case 'view':
      return 2;
    case 'trigger':
      return 3;
    default:
      return 4;
  }
}

function dropOrder(type: string): number {
  switch (type) {
    case 'trigger':
      return 0;
    case 'view':
      return 1;
    case 'index':
      return 2;
    case 'table':
      return 3;
    default:
      return 4;
  }
}

function dropStatement(row: SchemaRow): string {
  switch (row.type) {
    case 'table':
      return `DROP TABLE IF EXISTS ${quoteIdentifier(row.name)}`;
    case 'index':
      return `DROP INDEX IF EXISTS ${quoteIdentifier(row.name)}`;
    case 'view':
      return `DROP VIEW IF EXISTS ${quoteIdentifier(row.name)}`;
    case 'trigger':
      return `DROP TRIGGER IF EXISTS ${quoteIdentifier(row.name)}`;
    default:
      return '';
  }
}

/**
 * Builds a real SQLite image from the live driver. The Capacitor plugin can only export
 * logical JSON, so the binary is reconstructed through sql.js. Running the same code on
 * web, Android, and tests keeps the portable format identical on every platform.
 */
export async function exportPortableDatabase(driver: BackupQueryable): Promise<Uint8Array> {
  const schema = await driver.select<SchemaRow>(
    `SELECT type, name, sql FROM sqlite_master
      WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'`,
  );
  const orderedSchema = [...schema].sort(
    (left, right) => creationOrder(left.type) - creationOrder(right.type),
  );
  const tables = orderedSchema.filter((row) => row.type === 'table').map((row) => row.name);
  const rowsByTable = new Map<string, Record<string, unknown>[]>();
  for (const table of tables) {
    rowsByTable.set(
      table,
      await driver.select<Record<string, unknown>>(`SELECT * FROM ${quoteIdentifier(table)}`),
    );
  }

  const SQL = await initSqlJs();
  const database = new SQL.Database();
  database.run('PRAGMA foreign_keys = OFF');
  try {
    for (const row of orderedSchema) database.run(row.sql);
    for (const table of tables) {
      const rows = rowsByTable.get(table) ?? [];
      if (rows.length === 0) continue;
      const info = database.exec(`PRAGMA table_info(${quoteIdentifier(table)})`);
      const columns = (info[0]?.values ?? []).map((row) => String(row[1]));
      if (columns.length === 0) continue;
      const statement = database.prepare(
        `INSERT INTO ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      );
      try {
        for (const row of rows) {
          statement.run(columns.map((column) => (row[column] ?? null) as never));
        }
      } finally {
        statement.free();
      }
    }
    stripCredentialSecrets(database);
    assertIntegrity(database);
    const exported = database.export();
    if (exported.byteLength > MAX_DATABASE_BYTES) {
      throw new BackupError('The database is too large to package', 'backup_invalid_database');
    }
    return exported;
  } finally {
    database.close();
  }
}

/**
 * Validates the database inside a portable package, upgrades an older schema in a
 * temporary copy, removes credential material, and returns the bytes that may replace the
 * live database. The live database is never opened by this function.
 */
export async function preparePortableDatabase(
  bytes: Uint8Array,
  options: PrepareDatabaseOptions,
): Promise<PortableDatabaseSummary> {
  if (bytes.byteLength === 0) {
    throw new BackupError('The backup database is empty', 'backup_invalid_database');
  }
  if (bytes.byteLength > MAX_DATABASE_BYTES) {
    throw new BackupError('The backup database is larger than the supported limit', 'backup_invalid_database');
  }
  if (new TextDecoder().decode(bytes.subarray(0, 16)) !== 'SQLite format 3\u0000') {
    throw new BackupError('The backup does not contain a SQLite database', 'backup_invalid_database');
  }

  const SQL = await initSqlJs();
  const database = openDatabase(SQL, bytes);
  try {
    assertIntegrity(database);
    assertExamForgeDatabase(database, options.requiredTables ?? REQUIRED_DATABASE_TABLES);
    const schemaVersion = migrateStagedDatabase(database, options.maxSchemaVersion);
    stripCredentialSecrets(database);
    assertIntegrity(database);
    assertExamForgeDatabase(database, options.requiredTables ?? REQUIRED_DATABASE_TABLES);
    const userCount = Number(readSingleValue(database, 'SELECT COUNT(*) FROM users') ?? 0);
    const prepared = database.export();
    return { schemaVersion, userCount, bytes: prepared };
  } finally {
    database.close();
  }
}

/** Inspects a portable database without touching the live database. */
export async function inspectPortableDatabase(
  bytes: Uint8Array,
  maxSchemaVersion: number,
): Promise<PortableDatabaseSummary> {
  return preparePortableDatabase(bytes, { maxSchemaVersion });
}

/**
 * Extracts rows and schema from an already-validated portable database so the Capacitor
 * driver can replace the live database inside one driver transaction. The plugin has no
 * supported binary file-swap API, so a staged logical replacement is the atomic path.
 */
export async function extractDatabaseContents(bytes: Uint8Array): Promise<DatabaseContents> {
  const SQL = await initSqlJs();
  const database = openDatabase(SQL, bytes);
  try {
    assertIntegrity(database);
    const schema = createSchemaRows(database);
    const createStatements = [...schema]
      .sort((left, right) => creationOrder(left.type) - creationOrder(right.type))
      .map((row) => row.sql);
    const dropStatements = [...schema]
      .sort((left, right) => dropOrder(left.type) - dropOrder(right.type))
      .map(dropStatement)
      .filter((statement) => statement.length > 0);

    const tables: DatabaseTableContents[] = [];
    for (const name of tableNames(database)) {
      const info = database.exec(`PRAGMA table_info(${quoteIdentifier(name)})`);
      const columns = (info[0]?.values ?? []).map((row) => String(row[1]));
      const result = database.exec(`SELECT * FROM ${quoteIdentifier(name)}`);
      tables.push({ name, columns, rows: result[0]?.values ?? [] });
    }
    return { tables, createStatements, dropStatements };
  } finally {
    database.close();
  }
}

export function currentSchemaVersion(): number {
  return Math.max(...migrations.map((migration) => migration.version));
}

export const portableDatabaseInternals = {
  appliedVersions,
  tableNames,
};
