import { AppError } from '@/domain/errors';

export type BackupErrorCode =
  | 'backup_invalid_archive'
  | 'backup_unsafe_archive'
  | 'backup_missing_entry'
  | 'backup_invalid_manifest'
  | 'backup_unsupported_format'
  | 'backup_checksum_mismatch'
  | 'backup_invalid_database'
  | 'backup_foreign_database'
  | 'backup_schema_too_new'
  | 'backup_schema_incompatible'
  | 'restore_failed';

export class BackupError extends AppError {
  constructor(message: string, code: BackupErrorCode) {
    super(message, code);
    this.name = 'BackupError';
  }
}
