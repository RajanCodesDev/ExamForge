import type {
  TestRepository,
  TestListFilters,
  UserRepository,
} from '@/data/repositories/interfaces';
import type {
  ImportValidationResult,
  StoredUser,
  TestDetail,
  TestImportRecord,
  TestPreview,
  TestSummary,
} from '@/domain/entities';
import { AppError, NotFoundError } from '@/domain/errors';
import {
  buildPreview,
  parseImportText,
  validateTestDefinition,
} from '@/domain/test/validation';
import { nowIso } from '@/lib/id';

export interface ImportServiceResult {
  status: 'imported' | 'noop';
  preview: TestPreview;
  testId: string;
  version: number;
  warnings: string[];
}

export interface TestExportResult {
  fileName: string;
  json: string;
  version: number;
}

function exportFileName(title: string, version: number): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'test'}-v${version}.json`;
}

export class TestService {
  constructor(
    private readonly tests: TestRepository,
    private readonly users: UserRepository,
  ) {}

  /**
   * Import and library management are available to every local profile. The service
   * still verifies that the caller is a real stored user so a fabricated id cannot
   * write rows that point at a missing foreign key.
   */
  private async requireUser(userId: string): Promise<StoredUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('Sign in with a local profile first', 'forbidden');
    return user;
  }

  async list(userId: string, filters?: TestListFilters): Promise<TestSummary[]> {
    return this.tests.list(userId, filters);
  }

  async subjects(): Promise<string[]> {
    return this.tests.listSubjects();
  }

  async detail(userId: string, testId: string): Promise<TestDetail | null> {
    return this.tests.getDetail(userId, testId);
  }

  async imports(userId: string, limit = 100): Promise<TestImportRecord[]> {
    await this.requireUser(userId);
    return this.tests.listImports(limit);
  }

  async inspect(text: string): Promise<ImportValidationResult> {
    const parsed = parseImportText(text);
    if (!parsed.ok) return { ok: false, errors: parsed.errors };

    const definition = parsed.value;
    const preview = await buildPreview(definition);
    const existing = await this.tests.findSummaryBySourceId('', definition.id);
    // findSummaryBySourceId needs a user for aggregate columns; the identity lookup is
    // independent of the user, so an empty id is safe and returns zeroed aggregates.
    if (!existing) return { ok: true, errors: [], preview };

    const sameVersion = await this.tests.findVersionByNumber(existing.id, definition.version);
    if (sameVersion) {
      if (sameVersion.contentHash === preview.contentHash) {
        return {
          ok: true,
          errors: [],
          preview: {
            ...preview,
            warnings: [
              ...preview.warnings,
              `Version ${definition.version} is already imported with identical content. Nothing will be written.`,
            ],
          },
          existingImport: {
            version: sameVersion.version,
            createdAt: sameVersion.createdAt,
            identical: true,
          },
        };
      }
      return {
        ok: false,
        errors: [
          {
            path: 'version',
            message: `Version ${definition.version} already exists with different content. Increase the version number for changed tests.`,
          },
        ],
      };
    }

    const sameContent = await this.tests.findVersionByHash(existing.id, preview.contentHash);
    if (sameContent) {
      return {
        ok: false,
        errors: [
          {
            path: 'version',
            message: `This exact content was already imported as version ${sameContent.version}. Increase the content or the version number.`,
          },
        ],
      };
    }

    const latest = await this.tests.getLatestVersion(existing.id);
    if (latest && definition.version <= latest.version) {
      return {
        ok: false,
        errors: [
          {
            path: 'version',
            message: `Version ${definition.version} is older than the latest imported version ${latest.version}. Import a higher version number.`,
          },
        ],
      };
    }

    return { ok: true, errors: [], preview };
  }

  async import(text: string, userId: string): Promise<ImportServiceResult> {
    await this.requireUser(userId);
    const inspection = await this.inspect(text);
    if (!inspection.ok || !inspection.preview) {
      const message =
        inspection.errors.map((error) => error.message).join(' ') || 'The test file is invalid';
      throw new AppError(message, 'import_validation');
    }
    const preview = inspection.preview;

    if (inspection.existingImport?.identical) {
      const existing = await this.tests.findSummaryBySourceId(userId, preview.definition.id);
      if (!existing) throw new AppError('Imported test could not be found', 'import_missing');
      if (!existing.importedByCurrentUser) {
        const version = await this.tests.findVersionByNumber(
          existing.id,
          preview.definition.version,
        );
        if (version) {
          await this.tests.recordImport({
            testId: existing.id,
            testVersionId: version.id,
            importedBy: userId,
            contentHash: version.contentHash,
            warnings: preview.warnings,
            createdAt: nowIso(),
          });
        }
      }
      return {
        status: 'noop',
        preview,
        testId: existing.id,
        version: preview.definition.version,
        warnings: preview.warnings,
      };
    }

    const outcome = await this.tests.importDefinition({
      definition: preview.definition,
      contentHash: preview.contentHash,
      importedBy: userId,
      warnings: preview.warnings,
      createdAt: nowIso(),
    });

    return {
      status: 'imported',
      preview,
      testId: outcome.testId,
      version: outcome.version,
      warnings: preview.warnings,
    };
  }

  async setArchived(actorId: string, testId: string, archived: boolean): Promise<void> {
    await this.requireUser(actorId);
    await this.tests.setArchived(testId, archived ? nowIso() : null);
  }

  /**
   * Removes a test from one profile's library by dropping that profile's import links.
   * The immutable test/version rows and every other profile's copy stay intact, so people
   * who already imported the test keep it and past attempts remain readable. When no
   * profile still holds an import, the test disappears from library listings; importing
   * the same test again re-links it.
   */
  async deleteTest(userId: string, testId: string): Promise<void> {
    await this.requireUser(userId);
    const detail = await this.tests.getDetail(userId, testId);
    if (!detail || !detail.importedByCurrentUser) {
      throw new NotFoundError('That test is not in your library');
    }
    const removed = await this.tests.removeImports(userId, testId, nowIso());
    if (removed === 0) {
      throw new NotFoundError('That test is not in your library');
    }
  }

  /**
   * Exports the immutable stored definition rather than the current `tests` row, so the
   * file can reproduce exactly the version that was imported and attempted.
   */
  async exportDefinition(
    actorId: string,
    testId: string,
    versionNumber?: number,
  ): Promise<TestExportResult> {
    await this.requireUser(actorId);
    const detail = await this.tests.getDetail(actorId, testId);
    if (!detail) throw new NotFoundError('That test no longer exists');

    const version = versionNumber
      ? detail.versions.find((candidate) => candidate.version === versionNumber)
      : detail.versions[0];
    if (!version) throw new NotFoundError('That test version does not exist');

    return {
      fileName: exportFileName(version.definition.title, version.version),
      json: `${JSON.stringify(version.definition, null, 2)}\n`,
      version: version.version,
    };
  }

  async revalidate(text: string): Promise<ImportValidationResult['errors']> {
    const parsed = parseImportText(text);
    if (!parsed.ok) return parsed.errors;
    const validated = validateTestDefinition(parsed.value);
    return validated.ok ? [] : validated.errors;
  }
}
