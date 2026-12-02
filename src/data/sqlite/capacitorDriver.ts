import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { ExecResult, SqlDriver, SqlStatement, SqlValue } from '@/data/driver';

/**
 * Native SQLite behind Capacitor. The plugin is asynchronous, which is why the whole
 * driver contract is asynchronous. Only used on a real Android/iOS runtime; the PWA
 * uses the sql.js driver instead.
 */
export class CapacitorSqliteDriver implements SqlDriver {
  readonly kind = 'capacitor' as const;

  private constructor(private readonly database: SQLiteDBConnection) {}

  static async create(): Promise<CapacitorSqliteDriver> {
    const connection = new SQLiteConnection(CapacitorSQLite);
    const consistency = await connection.checkConnectionsConsistency();
    const isConn = await connection.isConnection('examforge', false);
    const database =
      consistency.result && isConn.result
        ? await connection.retrieveConnection('examforge', false)
        : await connection.createConnection('examforge', false, 'no-encryption', 1, false);
    await database.open();
    await database.execute('PRAGMA foreign_keys = ON;');
    return new CapacitorSqliteDriver(database);
  }

  async execute(sql: string, params?: SqlValue[]): Promise<ExecResult> {
    const result = await this.database.run(sql, (params ?? []) as unknown[]);
    return {
      changes: result.changes?.changes ?? 0,
      lastInsertRowid: result.changes?.lastId ?? null,
    };
  }

  async select<T>(sql: string, params?: SqlValue[]): Promise<T[]> {
    const result = await this.database.query(sql, (params ?? []) as unknown[]);
    return (result.values ?? []) as T[];
  }

  async transaction(statements: SqlStatement[]): Promise<ExecResult[]> {
    await this.database.beginTransaction();
    try {
      const results: ExecResult[] = [];
      for (const statement of statements) {
        results.push(await this.execute(statement.sql, statement.params));
      }
      await this.database.commitTransaction();
      return results;
    } catch (error) {
      try {
        await this.database.rollbackTransaction();
      } catch {
        // Preserve the original error.
      }
      throw error;
    }
  }

  async exportDatabase(): Promise<Uint8Array> {
    // exportToJson() produces a logical JSON document, not a SQLite file. Returning
    // those bytes under a .sqlite name would create a backup that cannot be opened.
    // Binary export/restore on Android is tracked as a packaging-phase task.
    throw new Error(
      'Binary database backup is not available on Android yet. Your data remains stored on this device.',
    );
  }

  async close(): Promise<void> {
    await this.database.close();
  }
}
