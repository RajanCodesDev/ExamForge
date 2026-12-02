import type BetterSqlite3 from 'better-sqlite3';
import type { ExecResult, SqlDriver, SqlStatement, SqlValue } from '../src/data/driver';

export class BetterSqliteDriver implements SqlDriver {
  readonly kind = 'electron' as const;

  constructor(private readonly database: BetterSqlite3.Database) {}

  async execute(sql: string, params?: SqlValue[]): Promise<ExecResult> {
    const statement = this.database.prepare(sql);
    const result = statement.run(...(params ?? []));
    return {
      changes: result.changes,
      lastInsertRowid:
        typeof result.lastInsertRowid === 'bigint'
          ? result.lastInsertRowid.toString()
          : result.lastInsertRowid,
    };
  }

  async select<T>(sql: string, params?: SqlValue[]): Promise<T[]> {
    const statement = this.database.prepare(sql);
    return statement.all(...(params ?? [])) as T[];
  }

  async transaction(statements: SqlStatement[]): Promise<ExecResult[]> {
    const run = this.database.transaction((batch: SqlStatement[]) =>
      batch.map((statement) => {
        const prepared = this.database.prepare(statement.sql);
        const result = prepared.run(...(statement.params ?? []));
        return {
          changes: result.changes,
          lastInsertRowid:
            typeof result.lastInsertRowid === 'bigint'
              ? result.lastInsertRowid.toString()
              : result.lastInsertRowid,
        } satisfies ExecResult;
      }),
    );
    return run(statements);
  }

  async exportDatabase(): Promise<Uint8Array> {
    return new Uint8Array(this.database.serialize());
  }

  async close(): Promise<void> {
    this.database.close();
  }
}
