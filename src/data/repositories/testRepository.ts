import type { RpcClient } from '@/data/rpcClient';
import type {
  CatalogTestDetail,
  CatalogTestSummary,
  ExamSection,
  TestDetail,
  TestImportRecord,
  TestSummary,
  TestVersion,
} from '@/domain/entities';
import type { Difficulty, ExamCategory } from '@/domain/test/schema';
import { isExamCategory, testDefinitionSchema } from '@/domain/test/schema';
// uuid not needed
import type {
  ImportDefinitionInput,
  ImportOutcome,
  TestListFilters,
  TestRepository,
} from './interfaces';
import { parseJson, requireJson, toNumber } from './rows';

function mapSummary(row: Record<string, unknown>): TestSummary {
  const difficulty: Difficulty =
    row.difficulty === 'easy' || row.difficulty === 'hard' ? (row.difficulty as Difficulty) : 'medium';
  return {
    id: String(row.id),
    sourceId: String(row.sourceId),
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category),
    subject: String(row.subject),
    difficulty,
    exam: isExamCategory(row.exam) ? (row.exam as ExamCategory) : null,
    tags: parseJson<string[]>(row.tagsJson ?? row.tags, []),
    archivedAt: (row.archivedAt as string | null) ?? null,
    latestVersion: toNumber(row.latestVersion, 1),
    totalQuestions: toNumber(row.totalQuestions),
    durationSeconds: toNumber(row.durationSeconds),
    totalMarks: toNumber(row.totalMarks),
    passingMarks: toNumber(row.passingMarks),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    attemptCount: toNumber(row.attemptCount),
    bestScore: row.bestScore === null || row.bestScore === undefined ? null : toNumber(row.bestScore),
    importedByCurrentUser:
      typeof row.importedByCurrentUser === 'boolean'
        ? row.importedByCurrentUser
        : toNumber(row.importedByCurrentUser) > 0,
  };
}

function mapVersion(row: Record<string, unknown>): TestVersion {
  const raw = requireJson<unknown>(row.definition ?? row.definitionJson, 'test definition');
  const parsed = testDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Stored test definition ${row.id} is invalid: ${parsed.error.issues[0]?.message ?? 'unknown error'}`,
    );
  }
  return {
    id: String(row.id),
    testId: String(row.testId),
    version: toNumber(row.version),
    contentHash: String(row.contentHash),
    definition: parsed.data,
    totalMarks: toNumber(row.totalMarks),
    questionCount: toNumber(row.questionCount),
    durationSeconds: toNumber(row.durationSeconds),
    importedBy: String(row.importedBy),
    createdAt: String(row.createdAt),
  };
}

function mapCatalogSummary(row: Record<string, unknown>): CatalogTestSummary {
  const examSectionId = String(row.examSectionId ?? row.exam ?? '');
  const examSectionTitle = String(row.examSectionTitle ?? row.exam ?? examSectionId);
  const difficulty: Difficulty =
    row.difficulty === 'easy' || row.difficulty === 'hard' ? (row.difficulty as Difficulty) : 'medium';
  return {
    entryId: String(row.entryId),
    testId: String(row.testId),
    testVersionId: String(row.testVersionId),
    sourceId: String(row.sourceId),
    exam: String(row.exam ?? examSectionTitle),
    examSectionId,
    examSectionTitle,
    title: String(row.title),
    description: String(row.description ?? ''),
    subject: String(row.subject),
    category: String(row.category),
    difficulty,
    tags: parseJson<string[]>(row.tags, []),
    version: toNumber(row.version, 1),
    totalQuestions: toNumber(row.totalQuestions),
    totalMarks: toNumber(row.totalMarks),
    passingMarks: toNumber(row.passingMarks),
    durationSeconds: toNumber(row.durationSeconds),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

function mapCatalogDetail(row: Record<string, unknown>): CatalogTestDetail {
  const raw = requireJson<unknown>(row.definition, 'catalog test definition');
  const parsed = testDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Catalog test definition ${row.entryId} is invalid: ${parsed.error.issues[0]?.message ?? 'unknown error'}`,
    );
  }
  return { ...mapCatalogSummary(row), definition: parsed.data };
}

export class SupabaseTestRepository implements TestRepository {
  constructor(private readonly rpc: RpcClient) {}

  async list(userId: string, filters: TestListFilters = {}): Promise<TestSummary[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_test_list_summaries', {
      p_user_id: userId,
      p_search: filters.search?.trim() || null,
      p_category: filters.category || null,
      p_subject: filters.subject || null,
      p_difficulty: filters.difficulty || null,
      p_exam: filters.exam || null,
      p_include_archived: Boolean(filters.includeArchived),
      p_include_unlinked: false,
      p_include_deleted: false,
    });
    return (Array.isArray(rows) ? rows : []).map((row) => mapSummary(row as Record<string, unknown>));
  }

  async getSummary(
    userId: string,
    testId: string,
    options: { includeUnlinked?: boolean } = {},
  ): Promise<TestSummary | null> {
    const rows = await this.rpc.rpc<unknown[]>('app_test_list_summaries', {
      p_user_id: userId,
      p_test_id: testId,
      p_include_unlinked: Boolean(options.includeUnlinked),
      p_include_archived: true,
      p_include_deleted: false,
    });
    const arr = Array.isArray(rows) ? rows : [];
    return arr.length ? mapSummary(arr[0] as Record<string, unknown>) : null;
  }

  async getDetail(userId: string, testId: string): Promise<TestDetail | null> {
    const summary = await this.getSummary(userId, testId);
    if (!summary) return null;
    const rows = await this.rpc.rpc<unknown[]>('app_test_get_versions', { p_test_id: testId });
    const versions = (Array.isArray(rows) ? rows : []).map((row) => mapVersion(row as Record<string, unknown>));
    return { ...summary, versions };
  }

  async getLatestVersion(testId: string): Promise<TestVersion | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_test_get_latest_version', { p_test_id: testId });
    if (!row) return null;
    return mapVersion(row);
  }

  async getVersionById(versionId: string): Promise<TestVersion | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_test_get_version_by_id', { p_version_id: versionId });
    if (!row) return null;
    return mapVersion(row);
  }

  async findSummaryBySourceId(userId: string, sourceId: string): Promise<TestSummary | null> {
    const rows = await this.rpc.rpc<unknown[]>('app_test_list_summaries', {
      p_user_id: userId,
      p_source_id: sourceId,
      p_include_unlinked: true,
      p_include_deleted: true,
      p_include_archived: true,
    });
    const arr = Array.isArray(rows) ? rows : [];
    return arr.length ? mapSummary(arr[0] as Record<string, unknown>) : null;
  }

  async findVersionByNumber(testId: string, version: number): Promise<TestVersion | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_test_find_version_by_number', {
      p_test_id: testId,
      p_version: version,
    });
    if (!row) return null;
    return mapVersion(row);
  }

  async findVersionByHash(testId: string, contentHash: string): Promise<TestVersion | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_test_find_version_by_hash', {
      p_test_id: testId,
      p_content_hash: contentHash,
    });
    if (!row) return null;
    return mapVersion(row);
  }

  async recordImport(input: {
    testId: string;
    testVersionId: string;
    importedBy: string;
    contentHash: string;
    warnings: string[];
    createdAt: string;
  }): Promise<void> {
    await this.rpc.rpc('app_test_record_import', {
      p_test_id: input.testId,
      p_test_version_id: input.testVersionId,
      p_imported_by: input.importedBy,
      p_content_hash: input.contentHash,
      p_warnings: input.warnings,
      p_created_at: input.createdAt,
    });
  }

  async importDefinition(input: ImportDefinitionInput): Promise<ImportOutcome> {
    return this.writeDefinition(input, true);
  }

  async materializeStandaloneDefinition(input: ImportDefinitionInput): Promise<ImportOutcome> {
    return this.writeDefinition(input, false);
  }

  private async writeDefinition(input: ImportDefinitionInput, linkImport: boolean): Promise<ImportOutcome> {
    const { definition, contentHash, importedBy, warnings, createdAt } = input;
    const result = await this.rpc.rpc<Record<string, unknown>>('app_test_import_definition', {
      p_definition: definition,
      p_content_hash: contentHash,
      p_imported_by: importedBy,
      p_warnings: warnings,
      p_created_at: createdAt,
      p_link_import: linkImport,
    });
    return {
      testId: String(result.testId),
      testVersionId: String(result.testVersionId),
      version: toNumber(result.version, definition.version),
    };
  }

  async removeImports(userId: string, testId: string, deletedAt: string): Promise<number> {
    const res = await this.rpc.rpc<number>('app_test_remove_imports', {
      p_user_id: userId,
      p_test_id: testId,
      p_deleted_at: deletedAt,
    });
    return toNumber(res, 0);
  }

  async removeImportsMany(userId: string, testIds: string[], deletedAt: string): Promise<number> {
    if (testIds.length === 0) return 0;
    const res = await this.rpc.rpc<number>('app_test_remove_imports_many', {
      p_user_id: userId,
      p_test_ids: testIds,
      p_deleted_at: deletedAt,
    });
    return toNumber(res, 0);
  }

  async listQuestionIds(versionId: string): Promise<{ id: string; sourceId: string }[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_test_list_question_ids', { p_version_id: versionId });
    return (Array.isArray(rows) ? rows : []).map((row) => ({
      id: String((row as Record<string, unknown>).id),
      sourceId: String((row as Record<string, unknown>).sourceId),
    }));
  }

  async setArchived(testId: string, archivedAt: string | null): Promise<void> {
    await this.rpc.rpc('app_test_set_archived', {
      p_test_id: testId,
      p_archived_at: archivedAt,
      p_updated_at: new Date().toISOString(),
    });
  }

  async setExam(testId: string, exam: ExamCategory | null): Promise<void> {
    await this.rpc.rpc('app_test_set_exam', {
      p_test_id: testId,
      p_exam: exam,
      p_updated_at: new Date().toISOString(),
    });
  }

  async listImports(limit = 100): Promise<TestImportRecord[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_test_list_imports', { p_limit: limit });
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id),
        testId: String(r.testId),
        testVersionId: String(r.testVersionId),
        testTitle: String(r.testTitle),
        version: toNumber(r.version),
        contentHash: String(r.contentHash),
        importedBy: String(r.importedBy),
        importedByName: String(r.importedByName),
        warnings: parseJson<string[]>(r.warnings, []),
        createdAt: String(r.createdAt),
      };
    });
  }

  async listSubjects(): Promise<string[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_test_list_subjects', {});
    return (Array.isArray(rows) ? rows : []).map((row) => String(row));
  }

  async listExamSections(): Promise<ExamSection[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_exam_sections_list', {});
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id),
        title: String(r.title),
        sortOrder: toNumber(r.sortOrder),
      };
    });
  }

  async listExamLibrary(exam?: string): Promise<CatalogTestSummary[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_catalog_list', {
      p_exam_section_id: exam || null,
    });
    return (Array.isArray(rows) ? rows : []).map((row) =>
      mapCatalogSummary(row as Record<string, unknown>),
    );
  }

  async getExamLibraryEntry(entryId: string): Promise<CatalogTestDetail | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_catalog_get', {
      p_entry_id: entryId,
    });
    return row ? mapCatalogDetail(row) : null;
  }
}

// Backwards-compatible aliases
export { SupabaseTestRepository as SqliteTestRepository };
export { SupabaseTestRepository as PostgresTestRepository };
export { SupabaseTestRepository as TestRepositoryImpl };
