import type { SqlDriver } from '@/data/driver';
import { AppError } from '@/domain/errors';
import { getElectronApi } from '@/platform/electronApi';

export interface BackupExportResult {
  fileName: string;
  location?: string;
  method: 'electron' | 'download';
}

export class BackupService {
  constructor(private readonly driver: SqlDriver) {}

  async exportDatabase(): Promise<BackupExportResult> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `examforge-backup-${stamp}.sqlite`;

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
