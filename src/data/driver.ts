export type SqlValue = string | number | null | Uint8Array;

export interface SqlStatement {
  sql: string;
  params?: SqlValue[];
}

export interface ExecResult {
  changes: number;
  lastInsertRowid: number | string | null;
}

export interface SqlDriver {
  readonly kind: 'web' | 'electron' | 'capacitor' | 'memory';
  execute(sql: string, params?: SqlValue[]): Promise<ExecResult>;
  select<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  transaction(statements: SqlStatement[]): Promise<ExecResult[]>;
  exportDatabase(): Promise<Uint8Array>;
  close(): Promise<void>;
}

export function normaliseParams(params?: SqlValue[]): SqlValue[] {
  return params ?? [];
}
