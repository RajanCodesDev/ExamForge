import initSqlJs, { type Database, type SqlValue as SqlJsValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { ExecResult, SqlDriver, SqlStatement, SqlValue } from '@/data/driver';
import type { SqlitePersistence } from './persistence';

function toSqlJsParams(params: SqlValue[] | undefined): SqlJsValue[] {
  return (params ?? []) as SqlJsValue[];
}

/**
 * sql.js keeps the database in memory; every committed write is exported to the
 * injected persistence (IndexedDB in the PWA) before the promise resolves, so a reload
 * or crash cannot silently lose an autosaved answer.
 */
export class WebSqliteDriver implements SqlDriver {
  readonly kind = 'web' as const;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private database: Database,
    private readonly persistence?: SqlitePersistence,
  ) {}

  static async create(persistence?: SqlitePersistence): Promise<WebSqliteDriver> {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const existing = persistence ? await persistence.load() : null;
    const database = existing ? new SQL.Database(existing) : new SQL.Database();
    database.run('PRAGMA foreign_keys = ON;');
    return new WebSqliteDriver(database, persistence);
  }

  /** Used by tests and Electron-side tooling that already owns a database. */
  static fromDatabase(database: Database, persistence?: SqlitePersistence): WebSqliteDriver {
    database.run('PRAGMA foreign_keys = ON;');
    return new WebSqliteDriver(database, persistence);
  }

  execute(sql: string, params?: SqlValue[]): Promise<ExecResult> {
    return this.enqueue(async () => {
      const result = this.runStatement(sql, params);
      await this.persist();
      return result;
    });
  }

  select<T>(sql: string, params?: SqlValue[]): Promise<T[]> {
    return this.enqueue(async () => this.readAll<T>(sql, params));
  }

  transaction(statements: SqlStatement[]): Promise<ExecResult[]> {
    return this.enqueue(async () => {
      this.database.run('BEGIN IMMEDIATE;');
      try {
        const results = statements.map((statement) =>
          this.runStatement(statement.sql, statement.params),
        );
        this.database.run('COMMIT;');
        await this.persist();
        return results;
      } catch (error) {
        try {
          this.database.run('ROLLBACK;');
        } catch {
          // The original error is more useful; SQLite may already have rolled back.
        }
        throw error;
      }
    });
  }

  async exportDatabase(): Promise<Uint8Array> {
    return this.enqueue(async () => this.database.export());
  }

  async restoreDatabase(bytes: Uint8Array): Promise<void> {
    return this.enqueue(async () => {
      const SQL = await initSqlJs({ locateFile: () => wasmUrl });
      const replacement = new SQL.Database(bytes);
      replacement.run('PRAGMA foreign_keys = ON;');
      const integrity = replacement.exec('PRAGMA integrity_check')[0]?.values[0]?.[0];
      if (integrity !== 'ok') {
        replacement.close();
        throw new Error('The selected SQLite backup failed integrity validation');
      }
      this.database.close();
      this.database = replacement;
      await this.persist();
    });
  }

  async close(): Promise<void> {
    await this.enqueue(async () => {
      await this.persist();
      this.database.close();
    });
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation, operation);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private runStatement(sql: string, params?: SqlValue[]): ExecResult {
    this.database.run(sql, toSqlJsParams(params));
    const changes = this.database.getRowsModified();
    const lastInsert = this.database.exec('SELECT last_insert_rowid() AS id');
    const raw = lastInsert[0]?.values[0]?.[0];
    const lastInsertRowid = typeof raw === 'number' || typeof raw === 'string' ? raw : null;
    return { changes, lastInsertRowid };
  }

  private readAll<T>(sql: string, params?: SqlValue[]): T[] {
    return this.readAllFromDatabase(this.database, sql, params);
  }

  private readAllFromDatabase<T>(
    database: Database,
    sql: string,
    params?: SqlValue[],
  ): T[] {
    const statement = database.prepare(sql);
    try {
      statement.bind(toSqlJsParams(params));
      const rows: T[] = [];
      while (statement.step()) {
        rows.push(statement.getAsObject() as T);
      }
      return rows;
    } finally {
      statement.free();
    }
  }

  private async persist(): Promise<void> {
    if (!this.persistence) return;
    await this.persistence.save(this.database.export());
  }
}
