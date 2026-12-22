import type {
  TestRepository,
  TestListFilters,
  UserRepository,
} from '@/data/repositories/interfaces';
import type {
  CatalogTestDetail,
  CatalogTestSummary,
  ExamSection,
  ImportValidationResult,
  StoredUser,
  TestDetail,
  TestImportRecord,
  TestPreview,
  TestSummary,
} from '@/domain/entities';
import { AppError, NotFoundError } from '@/domain/errors';
import {
  isExamCategory,
  type ExamCategory,
  type TestDefinition,
} from '@/domain/test/schema';
import {
  buildPreview,
  parseImportText,
  validateTestDefinition,
} from '@/domain/test/validation';
import { nowIso, uuid } from '@/lib/id';

/** Result of importing one or more shared tests into a profile's library. */
export interface BulkImportResult {
  imported: number;
  skipped: number;
  failed: number;
  renamed: number;
  importedTestIds: string[];
  skippedTestIds: string[];
  errors: { title: string; message: string }[];
}

export interface BulkImportItem {
  definition: TestDefinition;
  exam?: ExamCategory | null;
}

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
   * Import and library management are available to every profile. The service
   * still verifies that the caller is a real stored user so a fabricated id cannot
   * write rows that point at a missing foreign key.
   */
  private async requireUser(userId: string): Promise<StoredUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('Sign in to a profile first', 'forbidden');
    return user;
  }

  async list(userId: string, filters?: TestListFilters): Promise<TestSummary[]> {
    return this.tests.list(userId, filters);
  }

  async subjects(): Promise<string[]> {
    return this.tests.listSubjects();
  }

  async examSections(): Promise<ExamSection[]> {
    return this.tests.listExamSections();
  }

  /** Curated global Exam Library entries, separate from a profile's imports. */
  async listExamLibrary(exam?: ExamCategory): Promise<CatalogTestSummary[]> {
    return this.tests.listExamLibrary(exam);
  }

  async examLibraryEntry(entryId: string): Promise<CatalogTestDetail | null> {
    return this.tests.getExamLibraryEntry(entryId);
  }

  async detail(userId: string, testId: string): Promise<TestDetail | null> {
    return this.tests.getDetail(userId, testId);
  }

  async imports(userId: string, limit = 100): Promise<TestImportRecord[]> {
    await this.requireUser(userId);
    return this.tests.listImports(limit);
  }

  async inspect(text: string, userId = ''): Promise<ImportValidationResult> {
    const parsed = parseImportText(text);
    if (!parsed.ok) return { ok: false, errors: parsed.errors };

    const definition = parsed.value;
    const preview = await buildPreview(definition);
    // Passing the profile lets the inspection distinguish a shared version this profile
    // already imports from one that exists for another profile but can still be added here.
    const existing = await this.tests.findSummaryBySourceId(userId, definition.id);
    if (!existing) return { ok: true, errors: [], preview };

    const sameVersion = await this.tests.findVersionByNumber(existing.id, definition.version);
    if (sameVersion) {
      if (sameVersion.contentHash === preview.contentHash) {
        const importedByCurrentUser = Boolean(userId) && existing.importedByCurrentUser;
        return {
          ok: true,
          errors: [],
          preview: {
            ...preview,
            warnings: importedByCurrentUser
              ? [
                  ...preview.warnings,
                  `Version ${definition.version} is already imported with identical content. Nothing will be written.`,
                ]
              : preview.warnings,
          },
          existingImport: {
            version: sameVersion.version,
            createdAt: sameVersion.createdAt,
            identical: true,
            importedByCurrentUser,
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
    const inspection = await this.inspect(text, userId);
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
          return {
            status: 'imported',
            preview,
            testId: existing.id,
            version: preview.definition.version,
            warnings: preview.warnings,
          };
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

  /**
   * Imports a batch of shared tests. Tests this profile already imported are skipped,
   * never duplicated or version-bumped. If another profile's local row already owns a
   * source id with conflicting content, the incoming test gets a fresh unique source id
   * so every imported test has its own identity and nothing is overwritten.
   */
  async importMany(items: BulkImportItem[], userId: string): Promise<BulkImportResult> {
    await this.requireUser(userId);
    const result: BulkImportResult = {
      imported: 0,
      skipped: 0,
      failed: 0,
      renamed: 0,
      importedTestIds: [],
      skippedTestIds: [],
      errors: [],
    };

    for (const item of items) {
      const validated = validateTestDefinition(item.definition);
      if (!validated.ok) {
        result.failed += 1;
        result.errors.push({
          title: item.definition.title || 'Untitled test',
          message: validated.errors[0]?.message ?? 'The test definition is invalid',
        });
        continue;
      }
      const definition = validated.value;
      const existing = await this.tests.findSummaryBySourceId(userId, definition.id);
      if (existing?.importedByCurrentUser) {
        result.skipped += 1;
        result.skippedTestIds.push(existing.id);
        continue;
      }

      const exam = isExamCategory(item.exam) ? item.exam : null;
      let conflictId: string | null = null;
      if (existing) {
        // Another local row owns this source id. A deterministic id derived from the
        // incoming content lets a repeated import recognize the earlier remapped copy
        // instead of creating duplicates.
        const preview = await buildPreview(definition);
        conflictId = `${definition.id.slice(0, 80 - 9)}-${preview.contentHash.slice(0, 8)}`;
        const alreadyRemapped = await this.tests.findSummaryBySourceId(userId, conflictId);
        if (alreadyRemapped?.importedByCurrentUser) {
          result.skipped += 1;
          result.skippedTestIds.push(alreadyRemapped.id);
          continue;
        }
      }
      let outcome: ImportServiceResult;
      let renamed = false;
      try {
        outcome = await this.import(JSON.stringify(definition), userId);
      } catch (error) {
        const identityConflict =
          error instanceof AppError &&
          error.code === 'import_validation' &&
          existing !== null;
        if (!identityConflict) {
          result.failed += 1;
          result.errors.push({
            title: definition.title,
            message: error instanceof Error ? error.message : 'Import failed',
          });
          continue;
        }
        const retryDefinition: TestDefinition = {
          ...definition,
          id: conflictId ?? (await this.uniqueSourceId(definition.id)),
        };
        try {
          outcome = await this.import(JSON.stringify(retryDefinition), userId);
          renamed = true;
        } catch (retryError) {
          if (conflictId) {
            const fallback: TestDefinition = {
              ...definition,
              id: await this.uniqueSourceId(definition.id),
            };
            try {
              outcome = await this.import(JSON.stringify(fallback), userId);
              renamed = true;
            } catch (fallbackError) {
              result.failed += 1;
              result.errors.push({
                title: definition.title,
                message: fallbackError instanceof Error ? fallbackError.message : 'Import failed',
              });
              continue;
            }
          } else {
            result.failed += 1;
            result.errors.push({
              title: definition.title,
              message: retryError instanceof Error ? retryError.message : 'Import failed',
            });
            continue;
          }
        }
      }

      if (exam) await this.tests.setExam(outcome.testId, exam);
      if (renamed) result.renamed += 1;
      result.imported += 1;
      result.importedTestIds.push(outcome.testId);
    }

    return result;
  }

  private async uniqueSourceId(base: string): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const suffix = `-${uuid().replace(/-/g, '').slice(0, 8)}`;
      const candidate = `${base.slice(0, 80 - suffix.length)}${suffix}`;
      const existing = await this.tests.findSummaryBySourceId('', candidate);
      if (!existing) return candidate;
    }
    throw new AppError('Could not allocate a unique test ID', 'import_conflict');
  }

  async setArchived(actorId: string, testId: string, archived: boolean): Promise<void> {
    await this.requireUser(actorId);
    await this.tests.setArchived(testId, archived ? nowIso() : null);
  }

  /** Assigns an exam section (or clears it) for a test in this profile's library. */
  async setExam(
    actorId: string,
    testId: string,
    exam: ExamCategory | null,
  ): Promise<void> {
    await this.requireUser(actorId);
    if (exam !== null && !isExamCategory(exam)) {
      throw new AppError('Choose a supported exam section', 'validation');
    }
    const detail = await this.tests.getDetail(actorId, testId);
    if (!detail || !detail.importedByCurrentUser) {
      throw new NotFoundError('That test is not in your library');
    }
    await this.tests.setExam(testId, exam);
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

  /** Deletes several tests from one profile's library, preserving attempts/results. */
  async deleteTests(userId: string, testIds: string[]): Promise<number> {
    await this.requireUser(userId);
    const uniqueIds = [...new Set(testIds)];
    if (uniqueIds.length === 0) return 0;
    for (const testId of uniqueIds) {
      const detail = await this.tests.getDetail(userId, testId);
      if (!detail || !detail.importedByCurrentUser) {
        throw new NotFoundError('One of those tests is not in your library');
      }
    }
    const removed = await this.tests.removeImportsMany(userId, uniqueIds, nowIso());
    if (removed !== uniqueIds.length) {
      throw new NotFoundError('One of those tests is not in your library');
    }
    return removed;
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
