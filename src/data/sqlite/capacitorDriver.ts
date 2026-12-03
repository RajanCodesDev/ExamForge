import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { ExecResult, SqlDriver, SqlStatement, SqlValue } from '@/data/driver';

/**
 * Native SQLite behind Capacitor. The plugin is asynchronous, which is why the whole
 * driver contract is asynchronous. Only used on a real Android/iOS runtime; the PWA
 * uses the sql.js driver instead.
 */
export class CapacitorSqliteDriver implements SqlDriver {
  readonly kind = 'capacitor' as const;

  /**
   * The native plugin exposes one transaction per connection, not per caller. Answer
   * selection and navigation can issue overlapping saves, so every operation is queued;
   * otherwise the second transaction fails with "Already in transaction".
   */
  private queue: Promise<void> = Promise.resolve();

  private constructor(private readonly database: SQLiteDBConnection) {}

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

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
    return this.enqueue(async () => {
      const result = await this.database.run(sql, (params ?? []) as unknown[]);
      return {
        changes: result.changes?.changes ?? 0,
        lastInsertRowid: result.changes?.lastId ?? null,
      };
    });
  }

  async select<T>(sql: string, params?: SqlValue[]): Promise<T[]> {
    return this.enqueue(async () => {
      const result = await this.database.query(sql, (params ?? []) as unknown[]);
      return (result.values ?? []) as T[];
    });
  }

  async transaction(statements: SqlStatement[]): Promise<ExecResult[]> {
    return this.enqueue(async () => {
      await this.database.beginTransaction();
      try {
        const results: ExecResult[] = [];
        for (const statement of statements) {
          // The plugin's run() opens its own transaction unless told otherwise, which
          // would fail with "Already in transaction" inside this explicit block.
          const result = await this.database.run(
            statement.sql,
            (statement.params ?? []) as unknown[],
            false,
          );
          results.push({
            changes: result.changes?.changes ?? 0,
            lastInsertRowid: result.changes?.lastId ?? null,
          });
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
    });
  }

  async exportDatabase(): Promise<Uint8Array> {
    // The native plugin exposes a logical JSON export rather than a consistent binary
    // file copy. Return the JSON bytes explicitly so the backup service can name and
    // share the file correctly; calling it a .sqlite backup would be misleading.
    // TextEncoder is available in the Android WebView and avoids a polyfill.
    return this.enqueue(async () => {
      const exported = await this.database.exportToJson('full');
      return new TextEncoder().encode(JSON.stringify(exported, null, 2));
    });
  }

  async restoreDatabase(bytes: Uint8Array): Promise<void> {
    return this.enqueue(async () => {
      const json = new TextDecoder().decode(bytes);
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error('The selected Android backup is not valid JSON');
      }
      await CapacitorSQLite.importFromJson({ jsonstring: JSON.stringify(parsed) });
    });
  }

  async close(): Promise<void> {
    return this.enqueue(async () => {
      await this.database.close();
    });
  }
}
