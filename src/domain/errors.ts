export class AppError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'The requested record was not found') {
    super(message, 'not_found');
  }
}

export class DuplicateImportError extends AppError {
  constructor(message: string) {
    super(message, 'duplicate_import');
  }
}

export class VersionConflictError extends AppError {
  constructor(message: string) {
    super(message, 'version_conflict');
  }
}

export class AlreadySubmittedError extends AppError {
  constructor(message = 'This attempt has already been submitted') {
    super(message, 'already_submitted');
  }
}

export class InvalidCredentialsError extends AppError {
  constructor(message = 'Invalid username or password') {
    super(message, 'invalid_credentials');
  }
}

export class DuplicateAccountError extends AppError {
  constructor(message: string) {
    super(message, 'duplicate_account');
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return 'An unexpected error occurred';
}
