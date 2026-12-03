import type { SqlDriver } from '@/data/driver';
import { AppError } from '@/domain/errors';
import { getElectronApi } from '@/platform/electronApi';

export interface BackupExportResult {
  fileName: string;
  location?: string;
  method: 'electron' | 'download' | 'share';
}

export class BackupService {
  constructor(private readonly driver: SqlDriver) {}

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
