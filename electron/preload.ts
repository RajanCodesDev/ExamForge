import { contextBridge, ipcRenderer } from 'electron';
import type { AiCompletionRequest, AiKeyStatus } from '../src/domain/ai/types';
import type { ExecResult, SqlStatement, SqlValue } from '../src/data/driver';
import type { ElectronApi } from '../src/platform/electronApi';
import { IPC_CHANNELS } from './channels';

const api: ElectronApi = {
  platform: 'electron',
  db: {
    execute: (sql: string, params?: SqlValue[]): Promise<ExecResult> =>
      ipcRenderer.invoke(IPC_CHANNELS.execute, sql, params) as Promise<ExecResult>,
    select: <T>(sql: string, params?: SqlValue[]): Promise<T[]> =>
      ipcRenderer.invoke(IPC_CHANNELS.select, sql, params) as Promise<T[]>,
    transaction: (statements: SqlStatement[]): Promise<ExecResult[]> =>
      ipcRenderer.invoke(IPC_CHANNELS.transaction, statements) as Promise<ExecResult[]>,
    exportDatabase: (): Promise<number[]> =>
      ipcRenderer.invoke(IPC_CHANNELS.export) as Promise<number[]>,
    info: () => ipcRenderer.invoke(IPC_CHANNELS.info),
    saveBackup: (suggestedName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.saveBackup, suggestedName) as Promise<{
        saved: boolean;
        path?: string;
      }>,
    createSnapshot: (type: 'periodic' | 'daily' | 'recovery' | 'post-operation') =>
      ipcRenderer.invoke(IPC_CHANNELS.snapshot, type) as Promise<{
        path: string;
        backupType: string;
      }>,
    restoreBackup: () =>
      ipcRenderer.invoke(IPC_CHANNELS.restoreBackup) as Promise<{
        restored: boolean;
        path?: string;
      }>,
  },
  ai: {
    keyStatus: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiKeyStatus) as Promise<AiKeyStatus>,
    saveKey: (key: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiKeySet, key) as Promise<void>,
    clearKey: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiKeyClear) as Promise<void>,
    complete: (request: AiCompletionRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiComplete, request) as Promise<string>,
  },
  files: {
    saveText: (suggestedName: string, content: string, options?: { title?: string; mimeType?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.saveText, suggestedName, content, options) as Promise<{
        saved: boolean;
        path?: string;
      }>,
  },
};

contextBridge.exposeInMainWorld('examforge', api);
