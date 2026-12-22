import { z } from 'zod';

export const BACKUP_FORMAT = 'examforge-backup' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;
export const BACKUP_ARCHIVE_EXTENSION = 'zip' as const;

export const BACKUP_ENTRY_NAMES = {
  manifest: 'manifest.json',
  database: 'database.sqlite',
  checksums: 'checksums.json',
} as const;

/**
 * Portable backups deliberately never contain password or PIN hashes. Restored profiles
 * therefore become passwordless profiles until the owner sets a new PIN.
 */
export const PORTABLE_PASSWORDLESS_MARKER = '!passwordless';

/** Tables that must exist before a file can be treated as an ExamForge database. */
export const REQUIRED_DATABASE_TABLES = [
  'users',
  'tests',
  'test_versions',
  'test_sections',
  'questions',
  'test_attempts',
  'attempt_answers',
  'attempt_results',
  'test_imports',
  'schema_migrations',
] as const;

export const KNOWN_MIGRATION_NAMES = [
  'initial_schema',
  'local_profiles_and_attempt_integrity',
  'attempt_pause_support',
  'profile_soft_delete',
  'test_deletion_tombstones',
  'test_exam_assignment',
  'target_paper_preference',
  'daily_quiz_cache',
] as const;

export const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
export const MAX_DATABASE_BYTES = 512 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 1024 * 1024;
export const MAX_CHECKSUMS_BYTES = 1024 * 1024;
export const MAX_ARCHIVE_ENTRIES = 8;

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/, 'Expected a lowercase SHA-256 digest');

export const backupManifestSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().positive(),
  application: z.object({
    name: z.literal('ExamForge'),
    version: z.string().min(1).max(64),
  }),
  schemaVersion: z.number().int().nonnegative(),
  exportedAt: z.string().min(1).max(64),
  database: z.object({
    fileName: z.literal(BACKUP_ENTRY_NAMES.database),
    size: z.number().int().nonnegative(),
    sha256: sha256Schema,
  }),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export const backupChecksumsSchema = z.object({
  algorithm: z.literal('sha256'),
  database: sha256Schema,
  manifest: sha256Schema,
});

export type BackupManifest = z.infer<typeof backupManifestSchema>;
export type BackupChecksums = z.infer<typeof backupChecksumsSchema>;

export const SNAPSHOT_TYPES = [
  'periodic',
  'daily',
  'recovery',
  'post-operation',
  'pre-migration',
] as const;

export type SnapshotType = (typeof SNAPSHOT_TYPES)[number];

/**
 * Recovery-oriented snapshots are bounded per type. Manual portable exports are written
 * outside this list and are never pruned.
 */
export const SNAPSHOT_RETENTION: Record<SnapshotType, number> = {
  periodic: 10,
  daily: 5,
  recovery: 10,
  'post-operation': 5,
  'pre-migration': 5,
};

export interface SnapshotInfo {
  fileName: string;
  location: string;
  createdAt: string;
  sizeBytes: number;
  type: SnapshotType;
  valid: boolean;
  message?: string;
  databaseSha256?: string;
}

export interface PortableBackup {
  manifest: BackupManifest;
  databaseBytes: Uint8Array;
  manifestBytes: Uint8Array;
  checksumsBytes: Uint8Array;
}

export interface BackupPackageOptions {
  databaseBytes: Uint8Array;
  applicationVersion: string;
  schemaVersion: number;
  exportedAt?: string;
  metadata?: BackupManifest['metadata'];
}

export function isSnapshotType(value: unknown): value is SnapshotType {
  return typeof value === 'string' && (SNAPSHOT_TYPES as readonly string[]).includes(value);
}

export function isSupportedBackupFormat(manifest: BackupManifest): boolean {
  return manifest.format === BACKUP_FORMAT && manifest.formatVersion === BACKUP_FORMAT_VERSION;
}

export function snapshotTypeFromMetadata(manifest: BackupManifest): SnapshotType | null {
  const value = manifest.metadata?.snapshotType;
  return isSnapshotType(value) ? value : null;
}

function fileTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** `examforge-backup-20261205T055220.zip` */
export function backupFileName(date: Date = new Date()): string {
  return `examforge-backup-${fileTimestamp(date)}.${BACKUP_ARCHIVE_EXTENSION}`;
}

/** `ExamForge_Backup_20261205T055220_recovery.zip` */
export function snapshotFileName(type: SnapshotType, date: Date = new Date()): string {
  return `ExamForge_Backup_${fileTimestamp(date)}_${type}.${BACKUP_ARCHIVE_EXTENSION}`;
}
