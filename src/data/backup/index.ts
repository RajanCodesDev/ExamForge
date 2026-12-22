import type { SqlDriver } from '@/data/driver';
import {
  backupFileName,
  type BackupManifest,
  type BackupPackageOptions,
} from '@/domain/backup/format';
import { BackupError } from '@/domain/backup/errors';
import { createBackupPackage, readBackupPackage, sha256Hex } from './archive';
import {
  currentSchemaVersion,
  exportPortableDatabase,
  preparePortableDatabase,
  type PortableDatabaseSummary,
} from './portableDatabase';

export interface ExportedPortableBackup {
  bytes: Uint8Array;
  fileName: string;
  databaseSha256: string;
  schemaVersion: number;
  manifest: BackupManifest;
}

export interface PreparedPortableBackup {
  manifest: BackupManifest;
  prepared: PortableDatabaseSummary;
}

async function readLiveSchemaVersion(driver: SqlDriver): Promise<number> {
  try {
    const rows = await driver.select<{ version: number }>(
      'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations',
      [],
    );
    return rows[0]?.version ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Builds the single portable backup format used by every platform. The database is
 * reconstructed and credential-stripped before it is hashed, so the archive never
 * contains a password or PIN hash.
 */
export async function createPortableBackup(
  driver: SqlDriver,
  options: {
    applicationVersion: string;
    exportedAt?: Date;
    metadata?: BackupPackageOptions['metadata'];
  },
): Promise<ExportedPortableBackup> {
  const databaseBytes = await exportPortableDatabase(driver);
  const schemaVersion = await readLiveSchemaVersion(driver);
  const exportedAt = options.exportedAt ?? new Date();
  const packageBytes = await createBackupPackage({
    databaseBytes,
    applicationVersion: options.applicationVersion,
    schemaVersion,
    exportedAt: exportedAt.toISOString(),
    metadata: options.metadata,
  });
  const parsed = await readBackupPackage(packageBytes);
  return {
    bytes: packageBytes,
    fileName: backupFileName(exportedAt),
    databaseSha256: sha256Hex(databaseBytes),
    schemaVersion,
    manifest: parsed.manifest,
  };
}

/**
 * Fully validates a portable package before any live data is touched: archive safety,
 * manifest, checksums, SQLite identity, supported schema range, and a staged migration.
 */
export async function preparePortableBackup(
  bytes: Uint8Array,
  maxSchemaVersion: number = currentSchemaVersion(),
): Promise<PreparedPortableBackup> {
  const parsed = await readBackupPackage(bytes);
  if (parsed.manifest.schemaVersion > maxSchemaVersion) {
    throw new BackupError(
      `This backup uses database schema ${parsed.manifest.schemaVersion}, but this app supports up to ${maxSchemaVersion}. Update ExamForge before restoring it.`,
      'backup_schema_too_new',
    );
  }
  const prepared = await preparePortableDatabase(parsed.databaseBytes, { maxSchemaVersion });
  return { manifest: parsed.manifest, prepared };
}

export { backupFileName, createBackupPackage, readBackupPackage, sha256Hex };
export { currentSchemaVersion, exportPortableDatabase, preparePortableDatabase };
export type { BackupManifest, PortableDatabaseSummary };
