import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { ExecResult, SqlDriver, SqlStatement, SqlValue } from '@/data/driver';
import { exportPortableDatabase, extractDatabaseContents } from '@/data/backup/portableDatabase';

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
      const result = await this.database.run(sql, params ?? []);
      return {
        changes: result.changes?.changes ?? 0,
        lastInsertRowid: result.changes?.lastId ?? null,
      };
    });
  }

  async select<T>(sql: string, params?: SqlValue[]): Promise<T[]> {
    return this.enqueue(async () => {
      const result = await this.database.query(sql, params ?? []);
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

  /**
   * The plugin has no binary export API, so the live database is read through its own
   * connection and reconstructed as a real SQLite image. Both the read and the packaging
   * happen inside the driver queue, so an autosave cannot interleave with the snapshot.
   */
  async exportDatabase(): Promise<Uint8Array> {
    return this.enqueue(async () => {
      const queryable = {
        select: async <T>(sql: string, params?: SqlValue[]): Promise<T[]> => {
          const result = await this.database.query(sql, params ?? []);
          return (result.values ?? []) as T[];
        },
      };
      return exportPortableDatabase(queryable);
    });
  }

  /**
   * Replaces the live schema and rows in one transaction after the caller has validated
   * the portable archive. Foreign keys are disabled only for the replacement block; an
   * error rolls the transaction back, leaving the previous database intact.
   */
  async restoreDatabase(bytes: Uint8Array): Promise<void> {
    const contents = await extractDatabaseContents(bytes);
    return this.enqueue(async () => {
      await this.database.execute('PRAGMA foreign_keys = OFF;', false);
      try {
        await this.database.beginTransaction();
        try {
          for (const statement of contents.dropStatements) {
            await this.database.run(statement, [], false);
          }
          for (const statement of contents.createStatements) {
            await this.database.run(statement, [], false);
          }
          for (const table of contents.tables) {
            if (table.columns.length === 0) continue;
            const sql = `INSERT INTO ${quoteIdentifier(table.name)} (${table.columns
              .map(quoteIdentifier)
              .join(', ')}) VALUES (${table.columns.map(() => '?').join(', ')})`;
            for (const row of table.rows) {
              await this.database.run(sql, row as unknown[], false);
            }
          }
          await this.database.commitTransaction();
        } catch (error) {
          try {
            await this.database.rollbackTransaction();
          } catch {
            // Preserve the original error.
          }
          throw error;
        }
      } finally {
        await this.database.execute('PRAGMA foreign_keys = ON;', false);
      }
    });
  }

  async close(): Promise<void> {
    return this.enqueue(async () => {
      await this.database.close();
    });
  }
}

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
