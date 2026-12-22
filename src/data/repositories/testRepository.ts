import type { SqlDriver, SqlValue, SqlStatement } from '@/data/driver';
import type {
  TestDetail,
  TestImportRecord,
  TestSummary,
  TestVersion,
} from '@/domain/entities';
import type { Difficulty, ExamCategory, TestDefinition } from '@/domain/test/schema';
import { computeTotalMarks, isExamCategory, testDefinitionSchema } from '@/domain/test/schema';
import { uuid } from '@/lib/id';
import type {
  ImportDefinitionInput,
  ImportOutcome,
  TestListFilters,
  TestRepository,
} from './interfaces';
import { parseJson, requireJson, toNumber, type Params } from './rows';

interface SummaryRow {
  id: string;
  sourceId: string;
  title: string;
  description: string;
  category: string;
  subject: string;
  difficulty: string;
  exam: string | null;
  tagsJson: string;
  archivedAt: string | null;
  latestVersion: number;
  totalQuestions: number;
  durationSeconds: number;
  totalMarks: number;
  passingMarks: number;
  createdAt: string;
  updatedAt: string;
  attemptCount: number;
  bestScore: number | null;
  importedByCurrentUser: number;
}

interface VersionRow {
  id: string;
  testId: string;
  version: number;
  contentHash: string;
  definitionJson: string;
  totalMarks: number;
  questionCount: number;
  durationSeconds: number;
  importedBy: string;
  createdAt: string;
}

interface ImportRow {
  id: string;
  testId: string;
  testVersionId: string;
  testTitle: string;
  version: number;
  contentHash: string;
  importedBy: string;
  importedByName: string;
  warningsJson: string;
  createdAt: string;
}

function mapSummary(row: SummaryRow): TestSummary {
  const difficulty: Difficulty =
    row.difficulty === 'easy' || row.difficulty === 'hard' ? row.difficulty : 'medium';
  return {
    id: row.id,
    sourceId: row.sourceId,
    title: row.title,
    description: row.description,
    category: row.category,
    subject: row.subject,
    difficulty,
    exam: isExamCategory(row.exam) ? row.exam : null,
    tags: parseJson<string[]>(row.tagsJson, []),
    archivedAt: row.archivedAt,
    latestVersion: toNumber(row.latestVersion, 1),
    totalQuestions: toNumber(row.totalQuestions),
    durationSeconds: toNumber(row.durationSeconds),
    totalMarks: toNumber(row.totalMarks),
    passingMarks: toNumber(row.passingMarks),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    attemptCount: toNumber(row.attemptCount),
    bestScore: row.bestScore === null ? null : toNumber(row.bestScore),
    importedByCurrentUser: toNumber(row.importedByCurrentUser) > 0,
  };
}

function mapVersion(row: VersionRow): TestVersion {
  const raw = requireJson<unknown>(row.definitionJson, 'test definition');
  const parsed = testDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Stored test definition ${row.id} is invalid: ${parsed.error.issues[0]?.message ?? 'unknown error'}`,
    );
  }
  return {
    id: row.id,
    testId: row.testId,
    version: row.version,
    contentHash: row.contentHash,
    definition: parsed.data,
    totalMarks: row.totalMarks,
    questionCount: row.questionCount,
    durationSeconds: row.durationSeconds,
    importedBy: row.importedBy,
    createdAt: row.createdAt,
  };
}

const SUMMARY_SELECT = `
  SELECT
    t.id, t.source_id AS sourceId, t.title, t.description, t.category, t.subject,
    t.difficulty, t.exam, t.tags_json AS tagsJson, t.archived_at AS archivedAt,
    t.created_at AS createdAt, t.updated_at AS updatedAt,
    lv.version AS latestVersion, lv.total_marks AS totalMarks,
    lv.duration_seconds AS durationSeconds, lv.question_count AS totalQuestions,
    lv.passing_marks AS passingMarks,
    (SELECT COUNT(*) FROM test_attempts a WHERE a.test_id = t.id AND a.user_id = ?) AS attemptCount,
    (SELECT MAX(r.percentage) FROM attempt_results r WHERE r.test_id = t.id AND r.user_id = ?) AS bestScore,
    EXISTS(
      SELECT 1
      FROM test_imports i
      WHERE i.test_id = t.id AND i.imported_by = ?
    ) AS importedByCurrentUser
  FROM tests t
  JOIN test_versions lv
    ON lv.test_id = t.id
   AND lv.version = (SELECT MAX(version) FROM test_versions WHERE test_id = t.id)
`;

const VERSION_SELECT = `
  SELECT id, test_id AS testId, version, content_hash AS contentHash,
         definition_json AS definitionJson, total_marks AS totalMarks,
         question_count AS questionCount, duration_seconds AS durationSeconds,
         imported_by AS importedBy, created_at AS createdAt
  FROM test_versions
`;

export class SqliteTestRepository implements TestRepository {
  constructor(private readonly db: SqlDriver) {}

  private async summaries(
    userId: string,
    extraWhere: string[],
    extraParams: SqlValue[],
    options: { includeUnlinked?: boolean; includeDeleted?: boolean } = {},
  ) {
    const clauses = [...extraWhere];
    const appendedParams: SqlValue[] = [];
    if (!options.includeUnlinked) {
      clauses.push('EXISTS (SELECT 1 FROM test_imports link WHERE link.test_id = t.id)');
    }
    if (!options.includeDeleted) {
      clauses.push(
        'NOT EXISTS (SELECT 1 FROM test_deletions d WHERE d.test_id = t.id AND d.user_id = ?)',
      );
      appendedParams.push(userId);
    }
    const params: Params = [userId, userId, userId, ...extraParams, ...appendedParams];
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.select<SummaryRow>(
      `${SUMMARY_SELECT} ${where} ORDER BY t.updated_at DESC, t.title ASC`,
      params,
    );
    return rows.map(mapSummary);
  }

  async list(userId: string, filters: TestListFilters = {}): Promise<TestSummary[]> {
    const where: string[] = [];
    const params: SqlValue[] = [];
    if (!filters.includeArchived) where.push('t.archived_at IS NULL');
    if (filters.search?.trim()) {
      where.push('(t.title LIKE ? OR t.description LIKE ? OR t.tags_json LIKE ?)');
      const term = `%${filters.search.trim()}%`;
      params.push(term, term, term);
    }
    if (filters.category) {
      where.push('t.category = ?');
      params.push(filters.category);
    }
    if (filters.subject) {
      where.push('t.subject = ?');
      params.push(filters.subject);
    }
    if (filters.difficulty) {
      where.push('t.difficulty = ?');
      params.push(filters.difficulty);
    }
    if (filters.exam) {
      where.push('t.exam = ?');
      params.push(filters.exam);
    }
    return this.summaries(userId, where, params);
  }

  async getSummary(
    userId: string,
    testId: string,
    options: { includeUnlinked?: boolean } = {},
  ): Promise<TestSummary | null> {
    const summaries = await this.summaries(userId, ['t.id = ?'], [testId], {
      includeUnlinked: options.includeUnlinked,
    });
    return summaries[0] ?? null;
  }

  async getDetail(userId: string, testId: string): Promise<TestDetail | null> {
    const summary = await this.getSummary(userId, testId);
    if (!summary) return null;
    const rows = await this.db.select<VersionRow>(
      `${VERSION_SELECT} WHERE test_id = ? ORDER BY version DESC`,
      [testId],
    );
    return { ...summary, versions: rows.map(mapVersion) };
  }

  async getLatestVersion(testId: string): Promise<TestVersion | null> {
    const rows = await this.db.select<VersionRow>(
      `${VERSION_SELECT} WHERE test_id = ? ORDER BY version DESC LIMIT 1`,
      [testId],
    );
    return rows[0] ? mapVersion(rows[0]) : null;
  }

  async getVersionById(versionId: string): Promise<TestVersion | null> {
    const rows = await this.db.select<VersionRow>(`${VERSION_SELECT} WHERE id = ?`, [versionId]);
    return rows[0] ? mapVersion(rows[0]) : null;
  }

  async findSummaryBySourceId(userId: string, sourceId: string): Promise<TestSummary | null> {
    const summaries = await this.summaries(userId, ['t.source_id = ?'], [sourceId], {
      includeUnlinked: true,
      includeDeleted: true,
    });
    return summaries[0] ?? null;
  }

  async findVersionByNumber(testId: string, version: number): Promise<TestVersion | null> {
    const rows = await this.db.select<VersionRow>(
      `${VERSION_SELECT} WHERE test_id = ? AND version = ?`,
      [testId, version],
    );
    return rows[0] ? mapVersion(rows[0]) : null;
  }

  async findVersionByHash(testId: string, contentHash: string): Promise<TestVersion | null> {
    const rows = await this.db.select<VersionRow>(
      `${VERSION_SELECT} WHERE test_id = ? AND content_hash = ?`,
      [testId, contentHash],
    );
    return rows[0] ? mapVersion(rows[0]) : null;
  }

  async removeImports(userId: string, testId: string, deletedAt: string): Promise<number> {
    const results = await this.db.transaction([
      {
        sql: 'DELETE FROM test_imports WHERE imported_by = ? AND test_id = ?',
        params: [userId, testId],
      },
      {
        sql: `INSERT INTO test_deletions (user_id, test_id, deleted_at)
              VALUES (?, ?, ?)
              ON CONFLICT (user_id, test_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
        params: [userId, testId, deletedAt],
      },
    ]);
    return results[0]?.changes ?? 0;
  }

  async removeImportsMany(
    userId: string,
    testIds: string[],
    deletedAt: string,
  ): Promise<number> {
    if (testIds.length === 0) return 0;
    const statements: SqlStatement[] = [];
    for (const testId of testIds) {
      statements.push(
        {
          sql: 'DELETE FROM test_imports WHERE imported_by = ? AND test_id = ?',
          params: [userId, testId],
        },
        {
          sql: `INSERT INTO test_deletions (user_id, test_id, deleted_at)
                VALUES (?, ?, ?)
                ON CONFLICT (user_id, test_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
          params: [userId, testId, deletedAt],
        },
      );
    }
    const results = await this.db.transaction(statements);
    let removed = 0;
    for (let index = 0; index < results.length; index += 2) {
      removed += results[index]?.changes ?? 0;
    }
    return removed;
  }

  async recordImport(input: {
    testId: string;
    testVersionId: string;
    importedBy: string;
    contentHash: string;
    warnings: string[];
    createdAt: string;
  }): Promise<void> {
    await this.db.transaction([
      {
        sql: 'DELETE FROM test_deletions WHERE user_id = ? AND test_id = ?',
        params: [input.importedBy, input.testId],
      },
      {
        sql: `INSERT INTO test_imports
                (id, test_id, test_version_id, imported_by, content_hash, warnings_json, created_at)
              SELECT ?, ?, ?, ?, ?, ?, ?
              WHERE NOT EXISTS (
                SELECT 1 FROM test_imports
                WHERE test_id = ? AND test_version_id = ? AND imported_by = ?
              )`,
        params: [
          uuid(),
          input.testId,
          input.testVersionId,
          input.importedBy,
          input.contentHash,
          JSON.stringify(input.warnings),
          input.createdAt,
          input.testId,
          input.testVersionId,
          input.importedBy,
        ],
      },
    ]);
  }

  async importDefinition(input: ImportDefinitionInput): Promise<ImportOutcome> {
    return this.writeDefinition(input, true);
  }

  async materializeStandaloneDefinition(input: ImportDefinitionInput): Promise<ImportOutcome> {
    return this.writeDefinition(input, false);
  }

  private async writeDefinition(
    input: ImportDefinitionInput,
    linkImport: boolean,
  ): Promise<ImportOutcome> {
    const { definition, contentHash, importedBy, warnings, createdAt } = input;
    const existingRows = await this.db.select<{ id: string }>(
      'SELECT id FROM tests WHERE source_id = ?',
      [definition.id],
    );
    const testId = existingRows[0]?.id ?? uuid();
    const testVersionId = uuid();
    const importId = uuid();
    const totalMarks = computeTotalMarks(definition);
    const questionCount = definition.sections.reduce(
      (sum, section) => sum + section.questions.length,
      0,
    );
    const tagsJson = JSON.stringify(definition.tags ?? []);

    const statements: SqlStatement[] = [];

    if (existingRows[0]) {
      statements.push({
        sql: `UPDATE tests
              SET title = ?, description = ?, category = ?, subject = ?, difficulty = ?,
                  tags_json = ?, updated_at = ?
              WHERE id = ?`,
        params: [
          definition.title,
          definition.description,
          definition.category,
          definition.subject,
          definition.difficulty,
          tagsJson,
          createdAt,
          testId,
        ],
      });
    } else {
      statements.push({
        sql: `INSERT INTO tests
                (id, source_id, title, description, category, subject, difficulty, tags_json,
                 archived_at, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        params: [
          testId,
          definition.id,
          definition.title,
          definition.description,
          definition.category,
          definition.subject,
          definition.difficulty,
          tagsJson,
          createdAt,
          createdAt,
        ],
      });
    }

    statements.push({
      sql: `INSERT INTO test_versions
              (id, test_id, version, content_hash, definition_json, total_marks, question_count,
               duration_seconds, passing_marks, imported_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        testVersionId,
        testId,
        definition.version,
        contentHash,
        JSON.stringify(definition),
        totalMarks,
        questionCount,
        definition.durationSeconds,
        definition.passingMarks,
        importedBy,
        createdAt,
      ],
    });

    let globalQuestionIndex = 0;
    definition.sections.forEach((section, sectionIndex) => {
      const sectionId = uuid();
      const sectionMarks = section.questions.reduce((sum, question) => sum + question.marks, 0);
      statements.push({
        sql: `INSERT INTO test_sections
                (id, test_version_id, source_id, title, description, order_index,
                 question_count, total_marks)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          sectionId,
          testVersionId,
          section.id,
          section.title,
          section.description ?? null,
          sectionIndex,
          section.questions.length,
          sectionMarks,
        ],
      });

      for (const question of section.questions) {
        statements.push({
          sql: `INSERT INTO questions
                  (id, test_version_id, section_id, source_id, type, order_index, marks,
                   negative_marks, snapshot_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            uuid(),
            testVersionId,
            sectionId,
            question.id,
            question.type,
            globalQuestionIndex,
            question.marks,
            question.negativeMarks ?? 0,
            JSON.stringify(question),
          ],
        });
        globalQuestionIndex += 1;
      }
    });

    if (linkImport) {
      statements.push({
        sql: `INSERT INTO test_imports
                (id, test_id, test_version_id, imported_by, content_hash, warnings_json, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [
          importId,
          testId,
          testVersionId,
          importedBy,
          contentHash,
          JSON.stringify(warnings),
          createdAt,
        ],
      });

      statements.push({
        sql: 'DELETE FROM test_deletions WHERE user_id = ? AND test_id = ?',
        params: [importedBy, testId],
      });
    }

    await this.db.transaction(statements);
    return { testId, testVersionId, version: definition.version };
  }

  async listQuestionIds(versionId: string): Promise<{ id: string; sourceId: string }[]> {
    return this.db.select<{ id: string; sourceId: string }>(
      'SELECT id, source_id AS sourceId FROM questions WHERE test_version_id = ?',
      [versionId],
    );
  }

  async setArchived(testId: string, archivedAt: string | null): Promise<void> {
    await this.db.execute('UPDATE tests SET archived_at = ?, updated_at = ? WHERE id = ?', [
      archivedAt,
      new Date().toISOString(),
      testId,
    ]);
  }

  async setExam(testId: string, exam: ExamCategory | null): Promise<void> {
    await this.db.execute('UPDATE tests SET exam = ?, updated_at = ? WHERE id = ?', [
      exam,
      new Date().toISOString(),
      testId,
    ]);
  }

  async listImports(limit = 100): Promise<TestImportRecord[]> {
    const rows = await this.db.select<ImportRow>(
      `SELECT i.id, i.test_id AS testId, i.test_version_id AS testVersionId,
              t.title AS testTitle, v.version, i.content_hash AS contentHash,
              i.imported_by AS importedBy, u.username AS importedByName,
              i.warnings_json AS warningsJson, i.created_at AS createdAt
       FROM test_imports i
       JOIN tests t ON t.id = i.test_id
       JOIN test_versions v ON v.id = i.test_version_id
       JOIN users u ON u.id = i.imported_by
       ORDER BY i.created_at DESC
       LIMIT ?`,
      [limit],
    );
    return rows.map((row) => ({
      id: row.id,
      testId: row.testId,
      testVersionId: row.testVersionId,
      testTitle: row.testTitle,
      version: row.version,
      contentHash: row.contentHash,
      importedBy: row.importedBy,
      importedByName: row.importedByName,
      warnings: parseJson<string[]>(row.warningsJson, []),
      createdAt: row.createdAt,
    }));
  }

  async listSubjects(): Promise<string[]> {
    const rows = await this.db.select<{ subject: string }>(
      `SELECT DISTINCT t.subject AS subject
       FROM tests t
       WHERE t.archived_at IS NULL
         AND EXISTS (SELECT 1 FROM test_imports i WHERE i.test_id = t.id)
       ORDER BY t.subject ASC`,
    );
    return rows.map((row) => row.subject);
  }
}

export function countDefinitionQuestions(definition: TestDefinition): number {
  return definition.sections.reduce((sum, section) => sum + section.questions.length, 0);
}
