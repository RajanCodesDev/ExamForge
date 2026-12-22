import { Capacitor } from '@capacitor/core';
import type { SqlDriver } from '@/data/driver';
import { createPortableBackup, preparePortableBackup, readBackupPackage } from '@/data/backup';
import { migrations } from '@/data/sqlite/migrations';
import {
  SNAPSHOT_RETENTION,
  isSnapshotType,
  snapshotFileName,
  snapshotTypeFromMetadata,
  type SnapshotInfo,
  type SnapshotType,
} from '@/domain/backup/format';
import { AppError, errorMessage } from '@/domain/errors';
import { getElectronApi } from '@/platform/electronApi';

export type { SnapshotInfo, SnapshotType } from '@/domain/backup/format';

const ANDROID_SNAPSHOT_DIRECTORY = 'ExamForge/Backups';
const WEB_SNAPSHOT_DB = 'examforge-backups';
const WEB_SNAPSHOT_STORE = 'snapshots';

export interface BackupExportResult {
  fileName: string;
  location?: string;
  method: 'electron' | 'download' | 'share';
}

export interface SnapshotResult extends SnapshotInfo {
  method: 'electron' | 'capacitor' | 'indexeddb';
}

export interface RestoreResult {
  restored: boolean;
  location?: string;
  requiresReload: boolean;
}

function applicationVersion(): string {
  try {
    return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** Android keeps its snapshots in app-private files; the SQL engine itself is shared with web. */
function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function snapshotTypeFromFileName(fileName: string): SnapshotType | null {
  const match = /_([a-z-]+)\.zip$/i.exec(fileName);
  return match ? (isSnapshotType(match[1]) ? match[1] : null) : null;
}

function uniqueSnapshotFileName(existing: Set<string>, type: SnapshotType): string {
  const base = snapshotFileName(type);
  if (!existing.has(base)) return base;
  const stem = base.slice(0, -4);
  let counter = 2;
  while (existing.has(`${stem}_${counter}.zip`)) counter += 1;
  return `${stem}_${counter}.zip`;
}

async function describeSnapshot(
  fileName: string,
  location: string,
  fallback: { createdAt: string; sizeBytes: number },
  load: () => Promise<Uint8Array>,
): Promise<SnapshotInfo> {
  const guessedType = snapshotTypeFromFileName(fileName) ?? 'periodic';
  try {
    const bytes = await load();
    const parsed = await readBackupPackage(bytes);
    return {
      fileName,
      location,
      createdAt: parsed.manifest.exportedAt,
      sizeBytes: bytes.byteLength,
      type: snapshotTypeFromMetadata(parsed.manifest) ?? guessedType,
      valid: true,
      databaseSha256: parsed.manifest.database.sha256,
    };
  } catch (error) {
    return {
      fileName,
      location,
      createdAt: fallback.createdAt,
      sizeBytes: fallback.sizeBytes,
      type: guessedType,
      valid: false,
      message: errorMessage(error),
    };
  }
}

async function androidFilesystem() {
  return import('@capacitor/filesystem');
}

async function writeAndroidSnapshot(bytes: Uint8Array, fileName: string): Promise<void> {
  const { Directory, Filesystem } = await androidFilesystem();
  await Filesystem.writeFile({
    path: `${ANDROID_SNAPSHOT_DIRECTORY}/${fileName}`,
    data: bytesToBase64(bytes),
    directory: Directory.Data,
    recursive: true,
  });
}

async function readAndroidSnapshot(fileName: string): Promise<Uint8Array> {
  const { Directory, Filesystem } = await androidFilesystem();
  const result = await Filesystem.readFile({
    path: `${ANDROID_SNAPSHOT_DIRECTORY}/${fileName}`,
    directory: Directory.Data,
  });
  return base64ToBytes(String(result.data));
}

async function deleteAndroidSnapshot(fileName: string): Promise<void> {
  const { Directory, Filesystem } = await androidFilesystem();
  await Filesystem.deleteFile({
    path: `${ANDROID_SNAPSHOT_DIRECTORY}/${fileName}`,
    directory: Directory.Data,
  });
}

async function listAndroidSnapshots(): Promise<SnapshotInfo[]> {
  const { Directory, Filesystem } = await androidFilesystem();
  let files: { name: string; type: string; size: number; mtime: number }[];
  try {
    const result = await Filesystem.readdir({
      path: ANDROID_SNAPSHOT_DIRECTORY,
      directory: Directory.Data,
    });
    files = result.files;
  } catch {
    return [];
  }
  const snapshots: SnapshotInfo[] = [];
  for (const file of files) {
    if (file.type !== 'file' || !file.name.startsWith('ExamForge_Backup_') || !file.name.endsWith('.zip')) {
      continue;
    }
    snapshots.push(
      await describeSnapshot(
        file.name,
        `On this device: ${ANDROID_SNAPSHOT_DIRECTORY}`,
        { createdAt: new Date(file.mtime).toISOString(), sizeBytes: file.size },
        () => readAndroidSnapshot(file.name),
      ),
    );
  }
  return snapshots.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

interface StoredWebSnapshot {
  fileName: string;
  type: SnapshotType;
  createdAt: string;
  sizeBytes: number;
  databaseSha256: string;
  bytes: Uint8Array;
}

function openSnapshotDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new AppError('This browser cannot store automatic snapshots', 'backup_unavailable'));
      return;
    }
    const request = indexedDB.open(WEB_SNAPSHOT_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(WEB_SNAPSHOT_STORE)) {
        request.result.createObjectStore(WEB_SNAPSHOT_STORE, { keyPath: 'fileName' });
      }
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open snapshot storage'));
    request.onsuccess = () => resolve(request.result);
  });
}

async function listWebSnapshots(): Promise<SnapshotInfo[]> {
  const database = await openSnapshotDatabase();
  try {
    const records = await new Promise<StoredWebSnapshot[]>((resolve, reject) => {
      const transaction = database.transaction(WEB_SNAPSHOT_STORE, 'readonly');
      const request = transaction.objectStore(WEB_SNAPSHOT_STORE).getAll();
      request.onsuccess = () => resolve((request.result ?? []) as StoredWebSnapshot[]);
      request.onerror = () => reject(request.error ?? new Error('Could not list snapshots'));
    });
    const infos: SnapshotInfo[] = [];
    for (const record of records) {
      infos.push(
        await describeSnapshot(
          record.fileName,
          'This browser: IndexedDB',
          { createdAt: record.createdAt, sizeBytes: record.sizeBytes },
          async () => new Uint8Array(record.bytes),
        ),
      );
    }
    return infos.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  } finally {
    database.close();
  }
}

async function putWebSnapshot(record: StoredWebSnapshot): Promise<void> {
  const database = await openSnapshotDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(WEB_SNAPSHOT_STORE, 'readwrite');
      transaction.objectStore(WEB_SNAPSHOT_STORE).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not save snapshot'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Snapshot save aborted'));
    });
  } finally {
    database.close();
  }
}

async function readWebSnapshot(fileName: string): Promise<Uint8Array> {
  const database = await openSnapshotDatabase();
  try {
    const record = await new Promise<StoredWebSnapshot | undefined>((resolve, reject) => {
      const transaction = database.transaction(WEB_SNAPSHOT_STORE, 'readonly');
      const request = transaction.objectStore(WEB_SNAPSHOT_STORE).get(fileName);
      request.onsuccess = () => resolve(request.result as StoredWebSnapshot | undefined);
      request.onerror = () => reject(request.error ?? new Error('Could not read snapshot'));
    });
    if (!record) throw new AppError('That snapshot no longer exists', 'snapshot_missing');
    return new Uint8Array(record.bytes);
  } finally {
    database.close();
  }
}

async function deleteWebSnapshot(fileName: string): Promise<void> {
  const database = await openSnapshotDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(WEB_SNAPSHOT_STORE, 'readwrite');
      transaction.objectStore(WEB_SNAPSHOT_STORE).delete(fileName);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not delete snapshot'));
    });
  } finally {
    database.close();
  }
}

export class BackupService {
  constructor(private readonly driver: SqlDriver) {}

  /**
   * The main process owns the live Electron database, so it performs the native snapshot.
   * Web and Android snapshot the same portable archive through the shared layer.
   */
  async createSnapshot(type: SnapshotType = 'periodic'): Promise<SnapshotResult> {
    const electron = getElectronApi();
    if (electron) {
      // Electron's createSnapshot only supports periodic/daily/recovery/post-operation.
      // 'pre-migration' is handled separately via maybeCreatePreMigrationSnapshot.
      const safeType = (type === 'pre-migration' ? 'recovery' : type);
      const result = await electron.db.createSnapshot(safeType);
      return {
        fileName: result.path.split(/[\\/]/).pop() ?? 'ExamForge backup',
        location: result.path,
        type: safeType,
        method: 'electron',
        createdAt: new Date().toISOString(),
        sizeBytes: 0,
        valid: true,
        databaseSha256: undefined,
      };
    }

    const existing = await this.listSnapshots();
    const portable = await createPortableBackup(this.driver, {
      applicationVersion: applicationVersion(),
      metadata: { snapshotType: type },
    });

    if (isAndroidNative()) {
      const latest = existing.find((snapshot) => snapshot.type === type && snapshot.valid);
      if (latest?.databaseSha256 === portable.databaseSha256) {
        return { ...latest, method: 'capacitor' };
      }
      const fileName = uniqueSnapshotFileName(
        new Set(existing.map((snapshot) => snapshot.fileName)),
        type,
      );
      await writeAndroidSnapshot(portable.bytes, fileName);
      await this.prune('capacitor', type);
      return {
        fileName,
        location: `On this device: ${ANDROID_SNAPSHOT_DIRECTORY}`,
        createdAt: portable.manifest.exportedAt,
        sizeBytes: portable.bytes.byteLength,
        type,
        valid: true,
        databaseSha256: portable.databaseSha256,
        method: 'capacitor',
      };
    }

    const latest = existing.find((snapshot) => snapshot.type === type && snapshot.valid);
    if (latest?.databaseSha256 === portable.databaseSha256) {
      return { ...latest, method: 'indexeddb' };
    }
    const fileName = uniqueSnapshotFileName(
      new Set(existing.map((snapshot) => snapshot.fileName)),
      type,
    );
    const createdAt = portable.manifest.exportedAt;
    await putWebSnapshot({
      fileName,
      type,
      createdAt,
      sizeBytes: portable.bytes.byteLength,
      databaseSha256: portable.databaseSha256,
      bytes: portable.bytes,
    });
    await this.prune('indexeddb', type);
    return {
      fileName,
      location: 'This browser: IndexedDB',
      createdAt,
      sizeBytes: portable.bytes.byteLength,
      type,
      valid: true,
      databaseSha256: portable.databaseSha256,
      method: 'indexeddb',
    };
  }

  async listSnapshots(): Promise<SnapshotInfo[]> {
    const electron = getElectronApi();
    if (electron) {
      // Electron snapshot listing requires a new IPC channel; return empty for now.
      // Portable backups are the primary cross-platform mechanism.
      return [];
    }
    if (isAndroidNative()) return listAndroidSnapshots();
    try {
      return await listWebSnapshots();
    } catch {
      return [];
    }
  }

  async restoreSnapshot(fileName: string): Promise<RestoreResult> {
    const electron = getElectronApi();
    if (electron) {
      // Electron restore requires the native dialog; fallback to portable restore.
      throw new AppError('Electron snapshot restore requires the Restore backup control.', 'restore_unavailable');
    }
    const bytes = isAndroidNative()
      ? await readAndroidSnapshot(fileName)
      : await readWebSnapshot(fileName);
    return this.restoreBytes(bytes);
  }

  async restoreDatabase(): Promise<RestoreResult> {
    const electron = getElectronApi();
    if (electron) {
      const result = await electron.db.restoreBackup();
      return { restored: result.restored, location: result.path, requiresReload: result.restored };
    }
    throw new AppError('Choose a portable .zip backup with the Restore backup control.', 'restore_unavailable');
  }

  /**
   * Validates the archive completely, then writes a recovery snapshot before replacing the
   * live database. A validation or snapshot failure leaves the current database untouched.
   */
  async restoreBytes(bytes: Uint8Array): Promise<RestoreResult> {
    if (!this.driver.restoreDatabase) {
      throw new AppError('This platform cannot restore the selected backup', 'restore_unavailable');
    }
    const prepared = await preparePortableBackup(bytes);
    await this.createSnapshot('recovery');
    await this.driver.restoreDatabase(prepared.prepared.bytes);
    return { restored: true, requiresReload: true };
  }

  async exportDatabase(): Promise<BackupExportResult> {
    const electron = getElectronApi();
    if (electron) {
      const result = await electron.db.saveBackup('examforge-backup.zip');
      if (!result.saved) throw new AppError('Backup was cancelled', 'backup_cancelled');
      return {
        fileName: result.path ?? 'examforge-backup.zip',
        location: result.path,
        method: 'electron',
      };
    }

    const portable = await createPortableBackup(this.driver, {
      applicationVersion: applicationVersion(),
    });

    if (isAndroidNative()) {
      // The WebView file input is backed by Android's Storage Access Framework for
      // imports; the share sheet is the user-directed SAF export path.
      const { Directory, Filesystem } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      await Filesystem.writeFile({
        path: portable.fileName,
        data: bytesToBase64(portable.bytes),
        directory: Directory.Cache,
      });
      const uri = await Filesystem.getUri({ path: portable.fileName, directory: Directory.Cache });
      await Share.share({
        title: 'ExamForge portable backup',
        text: 'ExamForge portable backup (ZIP). Keep it somewhere safe.',
        url: uri.uri,
        dialogTitle: 'Save ExamForge backup',
      });
      return { fileName: portable.fileName, location: uri.uri, method: 'share' };
    }

    const buffer = portable.bytes.buffer.slice(
      portable.bytes.byteOffset,
      portable.bytes.byteOffset + portable.bytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = portable.fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return { fileName: portable.fileName, method: 'download' };
  }

  /**
   * Called before migrations in the renderer-driven platforms. Electron creates this
   * snapshot natively before its own bootstrap migration.
   */
  async maybeCreatePreMigrationSnapshot(): Promise<void> {
    if (getElectronApi()) return;
    let applied = 0;
    try {
      const rows = await this.driver.select<{ version: number }>(
        'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations',
      );
      applied = rows[0]?.version ?? 0;
    } catch {
      return;
    }
    if (applied <= 0) return;
    const pending = migrations.some((migration) => migration.version > applied);
    if (!pending) return;
    try {
      await this.createSnapshot('pre-migration');
    } catch (error) {
      console.warn('[examforge] pre-migration snapshot failed', error);
    }
  }

  private async prune(
    storage: 'capacitor' | 'indexeddb',
    type: SnapshotType,
  ): Promise<void> {
    const keep = SNAPSHOT_RETENTION[type];
    const snapshots = (await this.listSnapshots())
      .filter((snapshot) => snapshot.type === type)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    for (const snapshot of snapshots.slice(keep)) {
      try {
        if (storage === 'capacitor') await deleteAndroidSnapshot(snapshot.fileName);
        else await deleteWebSnapshot(snapshot.fileName);
      } catch {
        // Retention is best-effort; never fail an exam because pruning failed.
      }
    }
  }
}
