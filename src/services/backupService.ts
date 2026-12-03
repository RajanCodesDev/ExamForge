import type { SqlDriver } from '@/data/driver';
import { AppError } from '@/domain/errors';
import { getElectronApi } from '@/platform/electronApi';

export interface BackupExportResult {
  fileName: string;
  location?: string;
  method: 'electron' | 'download' | 'share';
}

export type SnapshotType = 'periodic' | 'daily' | 'recovery' | 'post-operation';

export interface SnapshotResult {
  fileName: string;
  location?: string;
  type: SnapshotType;
  method: 'electron' | 'capacitor' | 'indexeddb';
}

export interface RestoreResult {
  restored: boolean;
  location?: string;
  requiresReload: boolean;
}

export class BackupService {
  constructor(private readonly driver: SqlDriver) {}

  async createSnapshot(type: SnapshotType = 'periodic'): Promise<SnapshotResult> {
    const electron = getElectronApi();
    if (electron) {
      const result = await electron.db.createSnapshot(type);
      return {
        fileName: result.path.split(/[\\/]/).pop() ?? 'ExamForge backup',
        location: result.path,
        type,
        method: 'electron',
      };
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `ExamForge_Backup_${stamp}_${type}.json`;
    const bytes = await this.driver.exportDatabase();

    if (this.driver.kind === 'capacitor') {
      const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
      const json = new TextDecoder().decode(bytes);
      await Filesystem.writeFile({
        path: `ExamForge/Backups/${fileName}`,
        data: json,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      return { fileName, type, method: 'capacitor', location: fileName };
    }

    if (typeof indexedDB === 'undefined') {
      throw new AppError('Automatic snapshots require persistent browser storage', 'backup_unavailable');
    }
    await storeWebSnapshot({ fileName, type, createdAt: new Date().toISOString(), bytes: [...bytes] });
    return { fileName, type, method: 'indexeddb', location: 'IndexedDB: examforge-backups' };
  }

  async restoreDatabase(): Promise<RestoreResult> {
    const electron = getElectronApi();
    if (electron) {
      const result = await electron.db.restoreBackup();
      return { restored: result.restored, location: result.path, requiresReload: result.restored };
    }
    throw new AppError(
      'Choose a backup file with the Restore backup control.',
      'restore_unavailable',
    );
  }

  async restoreBytes(bytes: Uint8Array): Promise<RestoreResult> {
    if (!this.driver.restoreDatabase) {
      throw new AppError('This platform cannot restore the selected backup', 'restore_unavailable');
    }
    await this.createSnapshot('recovery');
    await this.driver.restoreDatabase(bytes);
    return { restored: true, requiresReload: true };
  }

  async exportDatabase(): Promise<BackupExportResult> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const logicalExport = this.driver.kind === 'capacitor';
    const fileName = `examforge-backup-${stamp}.${logicalExport ? 'json' : 'sqlite'}`;

    if (logicalExport) {
      const bytes = await this.driver.exportDatabase();
      const json = new TextDecoder().decode(bytes);
      // Android has no reliable binary snapshot export in the native plugin, so the
      // logical JSON export is written to the app cache and handed to the system share
      // sheet. The user chooses where the backup lives; it is not silently uploaded.
      const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      await Filesystem.writeFile({
        path: fileName,
        data: json,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      const uri = await Filesystem.getUri({
        path: fileName,
        directory: Directory.Cache,
      });
      await Share.share({
        title: 'ExamForge logical backup',
        text: 'ExamForge database export (JSON)',
        url: uri.uri,
        dialogTitle: 'Save ExamForge backup',
      });
      return { fileName, location: uri.uri, method: 'share' };
    }

    const electron = getElectronApi();
    if (electron) {
      // The main process owns the live better-sqlite3 handle and performs a
      // consistent backup itself; no renderer bytes are needed.
      const result = await electron.db.saveBackup(fileName);
      if (!result.saved) throw new AppError('Backup was cancelled', 'backup_cancelled');
      return { fileName, location: result.path, method: 'electron' };
    }

    const bytes = await this.driver.exportDatabase();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([buffer], { type: 'application/vnd.sqlite3' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return { fileName, method: 'download' };
  }
}

interface WebSnapshot {
  fileName: string;
  type: SnapshotType;
  createdAt: string;
  bytes: number[];
}

function storeWebSnapshot(snapshot: WebSnapshot): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('examforge-backups', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('snapshots', { keyPath: 'fileName' });
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open backup storage'));
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction('snapshots', 'readwrite');
      transaction.objectStore('snapshots').put(snapshot);
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error ?? new Error('Could not save automatic snapshot'));
      };
    };
  });
}
