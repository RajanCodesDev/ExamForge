import JSZip from 'jszip';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  BACKUP_ENTRY_NAMES,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  MAX_ARCHIVE_BYTES,
  MAX_ARCHIVE_ENTRIES,
  MAX_CHECKSUMS_BYTES,
  MAX_DATABASE_BYTES,
  MAX_MANIFEST_BYTES,
  backupChecksumsSchema,
  backupManifestSchema,
  isSupportedBackupFormat,
  type BackupManifest,
  type BackupPackageOptions,
  type PortableBackup,
} from '@/domain/backup/format';
import { BackupError } from '@/domain/backup/errors';

const ALLOWED_ENTRY_NAMES = new Set<string>(Object.values(BACKUP_ENTRY_NAMES));
const ZIP_CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const ZIP_END_OF_CENTRAL_DIRECTORY_MIN_BYTES = 22;
const ZIP_MAX_COMMENT_BYTES = 65_535;

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

export function sha256Hex(bytes: Uint8Array): string {
  return bytesToHex(sha256(bytes));
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function findEndOfCentralDirectory(view: DataView): number {
  const minimum = Math.max(0, view.byteLength - ZIP_END_OF_CENTRAL_DIRECTORY_MIN_BYTES - ZIP_MAX_COMMENT_BYTES);
  for (let offset = view.byteLength - ZIP_END_OF_CENTRAL_DIRECTORY_MIN_BYTES; offset >= minimum; offset -= 1) {
    if (readUint32(view, offset) === ZIP_END_OF_CENTRAL_DIRECTORY_SIGNATURE) return offset;
  }
  return -1;
}

/**
 * Reads the central directory without trusting JSZip. JSZip may collapse duplicate
 * entry names, so the archive is rejected before decompression if it contains duplicate
 * names, traversal segments, absolute paths, or unexpected entry sizes.
 */
export function assertSafeArchive(bytes: Uint8Array): void {
  if (bytes.byteLength === 0) {
    throw new BackupError('The selected file is empty', 'backup_invalid_archive');
  }
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) {
    throw new BackupError('The selected backup is larger than the supported 512 MB limit', 'backup_unsafe_archive');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndOfCentralDirectory(view);
  if (eocd < 0) {
    throw new BackupError('The selected file is not a valid ExamForge backup archive', 'backup_invalid_archive');
  }
  const entryCount = readUint16(view, eocd + 10);
  const centralOffset = readUint32(view, eocd + 16);
  if (entryCount === 0 || entryCount > MAX_ARCHIVE_ENTRIES) {
    throw new BackupError('The backup archive has an unexpected number of entries', 'backup_unsafe_archive');
  }
  if (centralOffset >= view.byteLength) {
    throw new BackupError('The backup archive directory is invalid', 'backup_invalid_archive');
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const seen = new Set<string>();
  let totalUncompressed = 0;
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > view.byteLength || readUint32(view, offset) !== ZIP_CENTRAL_DIRECTORY_SIGNATURE) {
      throw new BackupError('The backup archive directory is corrupt', 'backup_invalid_archive');
    }
    const uncompressedSize = readUint32(view, offset + 24);
    const nameLength = readUint16(view, offset + 28);
    const extraLength = readUint16(view, offset + 30);
    const commentLength = readUint16(view, offset + 32);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > view.byteLength) {
      throw new BackupError('The backup archive contains an invalid entry name', 'backup_invalid_archive');
    }
    let name: string;
    try {
      name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    } catch {
      throw new BackupError('The backup archive contains an invalid entry name', 'backup_invalid_archive');
    }
    if (
      name.includes('\\') ||
      name.startsWith('/') ||
      name.split('/').some((segment) => segment === '..' || segment === '.') ||
      !ALLOWED_ENTRY_NAMES.has(name)
    ) {
      throw new BackupError(`The backup archive contains an unexpected entry: ${name}`, 'backup_unsafe_archive');
    }
    if (seen.has(name)) {
      throw new BackupError(`The backup archive contains a duplicate entry: ${name}`, 'backup_unsafe_archive');
    }
    seen.add(name);
    const perEntryLimit =
      name === BACKUP_ENTRY_NAMES.database
        ? MAX_DATABASE_BYTES
        : name === BACKUP_ENTRY_NAMES.manifest
          ? MAX_MANIFEST_BYTES
          : MAX_CHECKSUMS_BYTES;
    if (uncompressedSize > perEntryLimit) {
      throw new BackupError(`The backup entry ${name} exceeds its size limit`, 'backup_unsafe_archive');
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_DATABASE_BYTES + MAX_MANIFEST_BYTES + MAX_CHECKSUMS_BYTES) {
      throw new BackupError('The backup exceeds the supported uncompressed size limit', 'backup_unsafe_archive');
    }
    offset = nameEnd + extraLength + commentLength;
  }
}

function parseJsonEntry(name: string, bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new BackupError(`The backup ${name} is not valid JSON`, 'backup_invalid_manifest');
  }
}

export async function createBackupPackage(options: BackupPackageOptions): Promise<Uint8Array> {
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const databaseSha256 = sha256Hex(options.databaseBytes);
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    application: { name: 'ExamForge', version: options.applicationVersion },
    schemaVersion: options.schemaVersion,
    exportedAt,
    database: {
      fileName: BACKUP_ENTRY_NAMES.database,
      size: options.databaseBytes.byteLength,
      sha256: databaseSha256,
    },
    ...(options.metadata ? { metadata: options.metadata } : {}),
  };
  const manifestBytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`);
  const checksumsBytes = new TextEncoder().encode(
    `${JSON.stringify(
      {
        algorithm: 'sha256',
        database: databaseSha256,
        manifest: sha256Hex(manifestBytes),
      },
      null,
      2,
    )}\n`,
  );

  const zip = new JSZip();
  zip.file(BACKUP_ENTRY_NAMES.manifest, manifestBytes, { date: new Date(exportedAt) });
  zip.file(BACKUP_ENTRY_NAMES.database, options.databaseBytes, { date: new Date(exportedAt) });
  zip.file(BACKUP_ENTRY_NAMES.checksums, checksumsBytes, { date: new Date(exportedAt) });
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType: 'application/zip',
  });
}

async function entryBytes(zip: JSZip, name: string, limit: number): Promise<Uint8Array> {
  const file = zip.file(name);
  if (!file) throw new BackupError(`The backup is missing ${name}`, 'backup_missing_entry');
  const bytes = await file.async('uint8array');
  if (bytes.byteLength > limit) {
    throw new BackupError(`The backup entry ${name} exceeds its size limit`, 'backup_unsafe_archive');
  }
  return bytes;
}

export async function readBackupPackage(bytes: Uint8Array): Promise<PortableBackup> {
  assertSafeArchive(bytes);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch {
    throw new BackupError('The backup archive could not be opened', 'backup_invalid_archive');
  }

  const manifestBytes = await entryBytes(zip, BACKUP_ENTRY_NAMES.manifest, MAX_MANIFEST_BYTES);
  const databaseBytes = await entryBytes(zip, BACKUP_ENTRY_NAMES.database, MAX_DATABASE_BYTES);
  const checksumsBytes = await entryBytes(zip, BACKUP_ENTRY_NAMES.checksums, MAX_CHECKSUMS_BYTES);

  const manifestParsed = backupManifestSchema.safeParse(parseJsonEntry('manifest.json', manifestBytes));
  if (!manifestParsed.success) {
    throw new BackupError('The backup manifest is missing required ExamForge fields', 'backup_invalid_manifest');
  }
  const manifest = manifestParsed.data;
  if (!isSupportedBackupFormat(manifest)) {
    throw new BackupError(
      `This backup uses format ${manifest.format} version ${manifest.formatVersion}; this app supports version ${BACKUP_FORMAT_VERSION}`,
      'backup_unsupported_format',
    );
  }

  const checksumsParsed = backupChecksumsSchema.safeParse(
    parseJsonEntry('checksums.json', checksumsBytes),
  );
  if (!checksumsParsed.success) {
    throw new BackupError('The backup checksums file is invalid', 'backup_invalid_manifest');
  }
  const checksums = checksumsParsed.data;

  if (manifest.database.size !== databaseBytes.byteLength) {
    throw new BackupError('The backup database size does not match its manifest', 'backup_checksum_mismatch');
  }
  const actualDatabaseHash = sha256Hex(databaseBytes);
  if (actualDatabaseHash !== manifest.database.sha256 || actualDatabaseHash !== checksums.database) {
    throw new BackupError('The backup database checksum does not match', 'backup_checksum_mismatch');
  }
  if (sha256Hex(manifestBytes) !== checksums.manifest) {
    throw new BackupError('The backup manifest checksum does not match', 'backup_checksum_mismatch');
  }

  return { manifest, databaseBytes, manifestBytes, checksumsBytes };
}
