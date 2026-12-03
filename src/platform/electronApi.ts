import type { ExecResult, SqlStatement, SqlValue } from '@/data/driver';

export interface ElectronDbInfo {
  path: string;
  kind: 'better-sqlite3';
}

export interface ElectronDbBridge {
  execute(sql: string, params?: SqlValue[]): Promise<ExecResult>;
  select<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  transaction(statements: SqlStatement[]): Promise<ExecResult[]>;
  exportDatabase(): Promise<number[]>;
  info(): Promise<ElectronDbInfo>;
  saveBackup(suggestedName: string): Promise<{ saved: boolean; path?: string }>;
  createSnapshot(type: 'periodic' | 'daily' | 'recovery' | 'post-operation'): Promise<{
    path: string;
    backupType: string;
  }>;
  restoreBackup(): Promise<{ restored: boolean; path?: string }>;
}

export interface ElectronApi {
  platform: 'electron';
  db: ElectronDbBridge;
  files: {
    saveText(
      suggestedName: string,
      content: string,
      options?: { title?: string; mimeType?: string },
    ): Promise<{ saved: boolean; path?: string }>;
  };
}

declare global {
  interface Window {
    examforge?: ElectronApi;
  }
}

export function getElectronApi(): ElectronApi | undefined {
  return typeof window !== 'undefined' ? window.examforge : undefined;
}
