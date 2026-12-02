import type { ExecResult, SqlDriver, SqlStatement, SqlValue } from '@/data/driver';
import type { ElectronApi } from '@/platform/electronApi';

export class ElectronSqlDriver implements SqlDriver {
  readonly kind = 'electron' as const;

  constructor(private readonly api: ElectronApi) {}

  execute(sql: string, params?: SqlValue[]): Promise<ExecResult> {
    return this.api.db.execute(sql, params);
  }

  select<T>(sql: string, params?: SqlValue[]): Promise<T[]> {
    return this.api.db.select<T>(sql, params);
  }

  transaction(statements: SqlStatement[]): Promise<ExecResult[]> {
    return this.api.db.transaction(statements);
  }

  async exportDatabase(): Promise<Uint8Array> {
    const bytes = await this.api.db.exportDatabase();
    return new Uint8Array(bytes);
  }

  async close(): Promise<void> {
    // The main process owns the connection lifetime.
  }
}
