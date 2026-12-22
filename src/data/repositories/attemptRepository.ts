import type { SqlDriver, SqlStatement, SqlValue } from '@/data/driver';
import type {
  Attempt,
  AttemptAnswer,
  AttemptHistoryItem,
  AttemptResultDetails,
  AttemptResultRecord,
  AttemptStatus,
  AttemptWithContext,
  ResumedAttempt,
  SubmissionReason,
  TestSummary,
  TestVersion,
} from '@/domain/entities';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import type { Difficulty, ExamCategory } from '@/domain/test/schema';
import { isExamCategory, testDefinitionSchema } from '@/domain/test/schema';
import { AlreadySubmittedError } from '@/domain/errors';
import type {
  AttemptHistoryPage,
  AttemptHistoryQuery,
  AttemptRepository,
  ResumeAttemptInput,
  SaveProgressInput,
  SubmitAttemptInput,
  ExtendAttemptTimeInput,
} from './interfaces';
import { nullableNumber, nullableString, parseJson, requireJson, toBoolean } from './rows';

interface AttemptRow {
  id: string;
  userId: string;
  testId: string;
  testVersionId: string;
  status: string;
  startedAt: string;
  deadlineAt: string;
  durationSeconds: number;
  submittedAt: string | null;
  submittedVia: string | null;
  timeTakenSeconds: number | null;
  pausedAt: string | null;
  pausedSeconds: number;
  currentQuestionIndex: number;
  lastActivityAt: string;
  createdAt: string;
}

interface AnswerRow {
  id: string;
  questionId: string;
  position: number;
  answerJson: string | null;
  isMarked: number | boolean;
  isVisited: number | boolean;
  snapshotJson: string;
  updatedAt: string;
}

interface AttemptContextRow extends AttemptRow {
  testSourceId: string;
  testTitle: string;
  testDescription: string;
  testCategory: string;
  testSubject: string;
  testDifficulty: string;
  exam: string | null;
  testTagsJson: string;
  testArchivedAt: string | null;
  testCreatedAt: string;
  testUpdatedAt: string;
  versionNumber: number;
  versionContentHash: string;
  versionDefinitionJson: string;
  versionTotalMarks: number;
  versionQuestionCount: number;
  versionDurationSeconds: number;
  versionPassingMarks: number;
  versionImportedBy: string;
  versionCreatedAt: string;
  attemptCount: number;
  bestScore: number | null;
}

interface HistoryRow {
  attemptId: string;
  testId: string;
  testTitle: string;
  subject: string;
  testVersion: number;
  status: string;
  totalScore: number | null;
  maxScore: number | null;
  percentage: number | null;
  accuracy: number | null;
  timeTakenSeconds: number | null;
  submittedAt: string | null;
  startedAt: string;
}

interface ResultRow {
  id: string;
  attemptId: string;
  userId: string;
  testId: string;
  testVersionId: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracy: number;
  timeTakenSeconds: number;
  sectionStatsJson: string;
  topicStatsJson: string;
  questionResultsJson: string;
  createdAt: string;
}

interface ResultDetailsRow extends ResultRow {
  testTitle: string;
  subject: string;
  testVersion: number;
}

interface InProgressRow extends AttemptRow {
  testSourceId: string;
  testTitle: string;
  testDescription: string;
  testCategory: string;
  testSubject: string;
  testDifficulty: string;
  exam: string | null;
  testTagsJson: string;
  testArchivedAt: string | null;
  testCreatedAt: string;
  testUpdatedAt: string;
  versionLatest: number;
  versionTotalMarks: number;
  versionQuestionCount: number;
  versionDurationSeconds: number;
  versionPassingMarks: number;
  attemptCount: number;
  bestScore: number | null;
}

const ATTEMPT_SELECT = `
  SELECT id, user_id AS userId, test_id AS testId, test_version_id AS testVersionId,
         status, started_at AS startedAt, deadline_at AS deadlineAt,
         duration_seconds AS durationSeconds, submitted_at AS submittedAt,
         submitted_via AS submittedVia, time_taken_seconds AS timeTakenSeconds,
         paused_at AS pausedAt, paused_seconds AS pausedSeconds,
         current_question_index AS currentQuestionIndex, last_activity_at AS lastActivityAt,
         created_at AS createdAt
  FROM test_attempts
`;

function mapAttempt(row: AttemptRow): Attempt {
  const status: AttemptStatus =
    row.status === 'submitted' || row.status === 'abandoned' ? row.status : 'in_progress';
  const submittedVia: SubmissionReason | null =
    row.submittedVia === 'manual' || row.submittedVia === 'timer' ? row.submittedVia : null;
  return {
    id: row.id,
    userId: row.userId,
    testId: row.testId,
    testVersionId: row.testVersionId,
    status,
    startedAt: row.startedAt,
    deadlineAt: row.deadlineAt,
    durationSeconds: row.durationSeconds,
    submittedAt: row.submittedAt,
    submittedVia,
    timeTakenSeconds: row.timeTakenSeconds,
    pausedAt: row.pausedAt,
    pausedSeconds: row.pausedSeconds,
    currentQuestionIndex: row.currentQuestionIndex,
    lastActivityAt: row.lastActivityAt,
    createdAt: row.createdAt,
  };
}

function mapSnapshotAnswer(row: AnswerRow, attemptId: string): AttemptAnswer {
  return {
    id: row.id,
    attemptId,
    questionId: row.questionId,
    position: row.position,
    answer: parseJson<unknown>(row.answerJson, null),
    isMarked: toBoolean(row.isMarked),
    isVisited: toBoolean(row.isVisited),
    questionSnapshot: requireJson<QuestionSnapshot>(row.snapshotJson, 'question snapshot'),
    updatedAt: row.updatedAt,
  };
}

function mapVersion(
  id: string,
  testId: string,
  version: number,
  contentHash: string,
  definitionJson: string,
  totalMarks: number,
  questionCount: number,
  durationSeconds: number,
  importedBy: string,
  createdAt: string,
): TestVersion {
  const raw = requireJson<unknown>(definitionJson, 'test definition');
  const parsed = testDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Stored test definition is invalid: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
  }
  return {
    id,
    testId,
    version,
    contentHash,
    definition: parsed.data,
    totalMarks,
    questionCount,
    durationSeconds,
    importedBy,
    createdAt,
  };
}

function mapResult(row: ResultRow): AttemptResultRecord {
  return {
    id: row.id,
    attemptId: row.attemptId,
    userId: row.userId,
    testId: row.testId,
    testVersionId: row.testVersionId,
    totalScore: row.totalScore,
    maxScore: row.maxScore,
    percentage: row.percentage,
    correctCount: row.correctCount,
    incorrectCount: row.incorrectCount,
    unansweredCount: row.unansweredCount,
    accuracy: row.accuracy,
    timeTakenSeconds: row.timeTakenSeconds,
    sectionStats: requireJson(row.sectionStatsJson, 'section statistics'),
    topicStats: requireJson(row.topicStatsJson, 'topic statistics'),
    questionResults: requireJson(row.questionResultsJson, 'question results'),
    createdAt: row.createdAt,
  };
}

function mapResultDetails(row: ResultDetailsRow): AttemptResultDetails {
  return {
    ...mapResult(row),
    testTitle: row.testTitle,
    subject: row.subject,
    testVersion: row.testVersion,
  };
}

const RESULT_SELECT = `
  SELECT id, attempt_id AS attemptId, user_id AS userId, test_id AS testId,
         test_version_id AS testVersionId, total_score AS totalScore, max_score AS maxScore,
         percentage, correct_count AS correctCount, incorrect_count AS incorrectCount,
         unanswered_count AS unansweredCount, accuracy, time_taken_seconds AS timeTakenSeconds,
         section_stats_json AS sectionStatsJson, topic_stats_json AS topicStatsJson,
         question_results_json AS questionResultsJson, created_at AS createdAt
  FROM attempt_results
`;

const RESULT_DETAILS_SELECT = `
  SELECT r.id, r.attempt_id AS attemptId, r.user_id AS userId, r.test_id AS testId,
         r.test_version_id AS testVersionId, r.total_score AS totalScore,
         r.max_score AS maxScore, r.percentage, r.correct_count AS correctCount,
         r.incorrect_count AS incorrectCount, r.unanswered_count AS unansweredCount,
         r.accuracy, r.time_taken_seconds AS timeTakenSeconds,
         r.section_stats_json AS sectionStatsJson, r.topic_stats_json AS topicStatsJson,
         r.question_results_json AS questionResultsJson, r.created_at AS createdAt,
         COALESCE(json_extract(v.definition_json, '$.title'), t.title) AS testTitle,
         COALESCE(json_extract(v.definition_json, '$.subject'), t.subject) AS subject,
         v.version AS testVersion
  FROM attempt_results r
  JOIN tests t ON t.id = r.test_id
  JOIN test_versions v ON v.id = r.test_version_id
`;

const HISTORY_SELECT = `
  SELECT a.id AS attemptId, a.test_id AS testId,
         COALESCE(json_extract(v.definition_json, '$.title'), t.title) AS testTitle,
         COALESCE(json_extract(v.definition_json, '$.subject'), t.subject) AS subject,
         v.version AS testVersion, a.status,
         r.total_score AS totalScore, r.max_score AS maxScore,
         r.percentage, r.accuracy, r.time_taken_seconds AS timeTakenSeconds,
         a.submitted_at AS submittedAt, a.started_at AS startedAt
  FROM test_attempts a
  JOIN tests t ON t.id = a.test_id
  JOIN test_versions v ON v.id = a.test_version_id
  LEFT JOIN attempt_results r ON r.attempt_id = a.id
`;

const HISTORY_FROM = `
  FROM test_attempts a
  JOIN tests t ON t.id = a.test_id
  JOIN test_versions v ON v.id = a.test_version_id
`;

function mapHistoryRow(row: HistoryRow): AttemptHistoryItem {
  const status: AttemptStatus =
    row.status === 'submitted' || row.status === 'abandoned' ? row.status : 'in_progress';
  return {
    attemptId: row.attemptId,
    testId: row.testId,
    testTitle: row.testTitle,
    subject: row.subject,
    testVersion: row.testVersion,
    status,
    totalScore: nullableNumber(row.totalScore),
    maxScore: nullableNumber(row.maxScore),
    percentage: nullableNumber(row.percentage),
    accuracy: nullableNumber(row.accuracy),
    timeTakenSeconds: nullableNumber(row.timeTakenSeconds),
    submittedAt: nullableString(row.submittedAt),
    startedAt: row.startedAt,
  };
}

function historyWhere(
  userId: string,
  query: AttemptHistoryQuery,
): { clause: string; params: SqlValue[] } {
  const clauses = ['a.user_id = ?'];
  const params: SqlValue[] = [userId];

  if (query.status && query.status !== 'all') {
    clauses.push('a.status = ?');
    params.push(query.status);
  }

  const search = query.search?.trim().toLowerCase();
  if (search) {
    clauses.push(`(
      instr(lower(COALESCE(json_extract(v.definition_json, '$.title'), t.title)), ?) > 0
      OR instr(lower(COALESCE(json_extract(v.definition_json, '$.subject'), t.subject)), ?) > 0
    )`);
    params.push(search, search);
  }

  return { clause: clauses.join(' AND '), params };
}

export class SqliteAttemptRepository implements AttemptRepository {
  constructor(private readonly db: SqlDriver) {}

  async findInProgress(userId: string, testId?: string): Promise<Attempt | null> {
    const rows = testId
      ? await this.db.select<AttemptRow>(
          `${ATTEMPT_SELECT} WHERE user_id = ? AND test_id = ? AND status = 'in_progress'
           ORDER BY started_at DESC LIMIT 1`,
          [userId, testId],
        )
      : await this.db.select<AttemptRow>(
          `${ATTEMPT_SELECT} WHERE user_id = ? AND status = 'in_progress'
           ORDER BY last_activity_at DESC LIMIT 1`,
          [userId],
        );
    return rows[0] ? mapAttempt(rows[0]) : null;
  }

  async create(attempt: Attempt, answers: AttemptAnswer[]): Promise<void> {
    const statements: SqlStatement[] = [
      {
        sql: `INSERT INTO test_attempts
                (id, user_id, test_id, test_version_id, status, started_at, deadline_at,
                 duration_seconds, submitted_at, submitted_via, time_taken_seconds,
                 paused_at, paused_seconds,
                 current_question_index, last_activity_at, created_at)
              VALUES (?, ?, ?, ?, 'in_progress', ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?)`,
        params: [
          attempt.id,
          attempt.userId,
          attempt.testId,
          attempt.testVersionId,
          attempt.startedAt,
          attempt.deadlineAt,
          attempt.durationSeconds,
          attempt.pausedAt,
          attempt.pausedSeconds,
          attempt.currentQuestionIndex,
          attempt.lastActivityAt,
          attempt.createdAt,
        ],
      },
    ];

    for (const answer of answers) {
      statements.push({
        sql: `INSERT INTO attempt_answers
                (id, attempt_id, question_id, source_question_id, position, answer_json,
                 is_marked, is_visited, question_snapshot_json, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
        params: [
          answer.id,
          attempt.id,
          answer.questionId,
          answer.questionSnapshot.id,
          answer.position,
          answer.isMarked ? 1 : 0,
          answer.isVisited ? 1 : 0,
          JSON.stringify(answer.questionSnapshot),
          attempt.startedAt,
          attempt.startedAt,
        ],
      });
    }

    // Mark the first question visited for a fresh attempt.
    if (answers.length > 0) {
      statements.push({
        sql: `UPDATE attempt_answers SET is_visited = 1
              WHERE attempt_id = ? AND position = 0`,
        params: [attempt.id],
      });
    }

    await this.db.transaction(statements);
  }

  async getById(attemptId: string, userId: string): Promise<Attempt | null> {
    const rows = await this.db.select<AttemptRow>(
      `${ATTEMPT_SELECT} WHERE id = ? AND user_id = ?`,
      [attemptId, userId],
    );
    return rows[0] ? mapAttempt(rows[0]) : null;
  }

  async getContext(attemptId: string, userId: string): Promise<AttemptWithContext | null> {
    const contextRows = await this.db.select<AttemptContextRow>(
      `SELECT a.id, a.user_id AS userId, a.test_id AS testId, a.test_version_id AS testVersionId,
              a.status, a.started_at AS startedAt, a.deadline_at AS deadlineAt,
              a.duration_seconds AS durationSeconds, a.submitted_at AS submittedAt,
              a.submitted_via AS submittedVia, a.time_taken_seconds AS timeTakenSeconds,
              a.paused_at AS pausedAt, a.paused_seconds AS pausedSeconds,
              a.current_question_index AS currentQuestionIndex,
              a.last_activity_at AS lastActivityAt, a.created_at AS createdAt,
              t.title AS testTitle, t.description AS testDescription, t.category AS testCategory,
              t.subject AS testSubject, t.difficulty AS testDifficulty, t.exam AS exam,
              t.tags_json AS testTagsJson, t.source_id AS testSourceId,
              t.archived_at AS testArchivedAt, t.created_at AS testCreatedAt,
              t.updated_at AS testUpdatedAt,
              v.version AS versionNumber, v.content_hash AS versionContentHash,
              v.definition_json AS versionDefinitionJson, v.total_marks AS versionTotalMarks,
              v.question_count AS versionQuestionCount,
              v.duration_seconds AS versionDurationSeconds,
              v.passing_marks AS versionPassingMarks,
              v.imported_by AS versionImportedBy, v.created_at AS versionCreatedAt,
              (SELECT COUNT(*) FROM test_attempts x WHERE x.test_id = a.test_id AND x.user_id = a.user_id) AS attemptCount,
              (SELECT MAX(r.percentage) FROM attempt_results r WHERE r.test_id = a.test_id AND r.user_id = a.user_id) AS bestScore,
              EXISTS(SELECT 1 FROM test_imports i WHERE i.test_id = a.test_id AND i.imported_by = a.user_id) AS importedByCurrentUser
       FROM test_attempts a
       JOIN tests t ON t.id = a.test_id
       JOIN test_versions v ON v.id = a.test_version_id
       WHERE a.id = ? AND a.user_id = ?`,
      [attemptId, userId],
    );
    const row = contextRows[0];
    if (!row) return null;

    const answerRows = await this.db.select<AnswerRow>(
      `SELECT id, question_id AS questionId, position, answer_json AS answerJson,
              is_marked AS isMarked, is_visited AS isVisited,
              question_snapshot_json AS snapshotJson, updated_at AS updatedAt
       FROM attempt_answers WHERE attempt_id = ? ORDER BY position ASC`,
      [attemptId],
    );
    const answers = answerRows.map((answer) => mapSnapshotAnswer(answer, attemptId));
    const attempt = mapAttempt(row);
    const difficulty: Difficulty =
      row.testDifficulty === 'easy' || row.testDifficulty === 'hard' ? row.testDifficulty : 'medium';
    const exam: ExamCategory | null = isExamCategory(row.exam) ? row.exam : null;
    const test: TestSummary = {
      id: row.testId,
      sourceId: row.testSourceId,
      title: row.testTitle,
      description: row.testDescription,
      category: row.testCategory,
      subject: row.testSubject,
      difficulty,
      exam,
      tags: parseJson<string[]>(row.testTagsJson, []),
      archivedAt: row.testArchivedAt,
      latestVersion: row.versionNumber,
      totalQuestions: row.versionQuestionCount,
      durationSeconds: row.versionDurationSeconds,
      totalMarks: row.versionTotalMarks,
      passingMarks: row.versionPassingMarks,
      createdAt: row.testCreatedAt,
      updatedAt: row.testUpdatedAt,
      attemptCount: row.attemptCount,
      bestScore: nullableNumber(row.bestScore),
      importedByCurrentUser: Number((row as unknown as { importedByCurrentUser?: number }).importedByCurrentUser ?? 0) > 0,
    };

    return {
      attempt,
      test,
      testVersion: mapVersion(
        row.testVersionId,
        row.testId,
        row.versionNumber,
        row.versionContentHash,
        row.versionDefinitionJson,
        row.versionTotalMarks,
        row.versionQuestionCount,
        row.versionDurationSeconds,
        row.versionImportedBy,
        row.versionCreatedAt,
      ),
      questions: answers.map((answer) => answer.questionSnapshot),
      answers,
    };
  }

  async saveProgress(input: SaveProgressInput): Promise<void> {
    const results = await this.db.transaction([
      {
        sql: `UPDATE attempt_answers
              SET answer_json = ?, is_marked = ?, is_visited = ?, updated_at = ?
              WHERE attempt_id = ? AND source_question_id = ?
                AND EXISTS (
                  SELECT 1 FROM test_attempts
                  WHERE id = ? AND user_id = ? AND status = 'in_progress'
                )`,
        params: [
          input.answerJson,
          input.isMarked ? 1 : 0,
          input.isVisited ? 1 : 0,
          input.updatedAt,
          input.attemptId,
          input.sourceQuestionId,
          input.attemptId,
          input.userId,
        ],
      },
      {
        sql: `UPDATE test_attempts
              SET current_question_index = ?, last_activity_at = ?
              WHERE id = ? AND user_id = ? AND status = 'in_progress'`,
        params: [
          input.currentQuestionIndex,
          input.updatedAt,
          input.attemptId,
          input.userId,
        ],
      },
    ]);
    if ((results[0]?.changes ?? 0) === 0 || (results[1]?.changes ?? 0) === 0) {
      throw new AlreadySubmittedError();
    }
  }

  async pause(attemptId: string, userId: string, pausedAt: string): Promise<boolean> {
    const result = await this.db.execute(
      `UPDATE test_attempts
       SET paused_at = ?, last_activity_at = ?
       WHERE id = ? AND user_id = ? AND status = 'in_progress' AND paused_at IS NULL`,
      [pausedAt, pausedAt, attemptId, userId],
    );
    return (result.changes ?? 0) > 0;
  }

  async resume(input: ResumeAttemptInput): Promise<boolean> {
    const result = await this.db.execute(
      `UPDATE test_attempts
       SET paused_at = NULL, deadline_at = ?, paused_seconds = ?, last_activity_at = ?
       WHERE id = ? AND user_id = ? AND status = 'in_progress' AND paused_at = ?`,
      [
        input.deadlineAt,
        input.pausedSeconds,
        input.resumedAt,
        input.attemptId,
        input.userId,
        input.expectedPausedAt,
      ],
    );
    return (result.changes ?? 0) > 0;
  }

  async extendTime(input: ExtendAttemptTimeInput): Promise<boolean> {
    const result = await this.db.execute(
      `UPDATE test_attempts
       SET deadline_at = ?, duration_seconds = ?, last_activity_at = ?
       WHERE id = ? AND user_id = ? AND status = 'in_progress'`,
      [
        input.deadlineAt,
        input.durationSeconds,
        input.extendedAt,
        input.attemptId,
        input.userId,
      ],
    );
    return (result.changes ?? 0) > 0;
  }

  async submit(attemptId: string, userId: string, input: SubmitAttemptInput): Promise<void> {
    const { result, submittedAt, submittedVia, timeTakenSeconds } = input;
    const insert = {
      sql: `INSERT INTO attempt_results
              (id, attempt_id, user_id, test_id, test_version_id, total_score, max_score,
               percentage, correct_count, incorrect_count, unanswered_count, accuracy,
               time_taken_seconds, section_stats_json, topic_stats_json,
               question_results_json, created_at)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (
              SELECT 1 FROM test_attempts
              WHERE id = ? AND user_id = ? AND status = 'in_progress'
            )`,
      params: [
        result.id,
        result.attemptId,
        result.userId,
        result.testId,
        result.testVersionId,
        result.totalScore,
        result.maxScore,
        result.percentage,
        result.correctCount,
        result.incorrectCount,
        result.unansweredCount,
        result.accuracy,
        result.timeTakenSeconds,
        JSON.stringify(result.sectionStats),
        JSON.stringify(result.topicStats),
        JSON.stringify(result.questionResults),
        result.createdAt,
        attemptId,
        userId,
      ],
    };
    const update = {
      sql: `UPDATE test_attempts
            SET status = 'submitted', submitted_at = ?, submitted_via = ?,
                time_taken_seconds = ?, last_activity_at = ?
            WHERE id = ? AND user_id = ? AND status = 'in_progress'`,
      params: [submittedAt, submittedVia, timeTakenSeconds, submittedAt, attemptId, userId],
    };
    const results = await this.db.transaction([insert, update]);
    if ((results[0]?.changes ?? 0) === 0 || (results[1]?.changes ?? 0) === 0) {
      throw new AlreadySubmittedError();
    }
  }

  async listHistory(userId: string): Promise<AttemptHistoryItem[]> {
    const where = historyWhere(userId, {});
    const rows = await this.db.select<HistoryRow>(
      `${HISTORY_SELECT}
       WHERE ${where.clause}
       ORDER BY a.started_at DESC, a.id DESC`,
      where.params,
    );
    return rows.map(mapHistoryRow);
  }

  async listHistoryPage(
    userId: string,
    query: AttemptHistoryQuery = {},
  ): Promise<AttemptHistoryPage> {
    const limit = Math.min(Math.max(Math.floor(query.limit ?? 25), 1), 100);
    const offset = Math.max(Math.floor(query.offset ?? 0), 0);
    const where = historyWhere(userId, query);
    const [rows, totals] = await Promise.all([
      this.db.select<HistoryRow>(
        `${HISTORY_SELECT}
         WHERE ${where.clause}
         ORDER BY a.started_at DESC, a.id DESC
         LIMIT ? OFFSET ?`,
        [...where.params, limit, offset],
      ),
      this.db.select<{ total: number }>(
        `SELECT COUNT(*) AS total ${HISTORY_FROM} WHERE ${where.clause}`,
        where.params,
      ),
    ]);

    return {
      items: rows.map(mapHistoryRow),
      total: totals[0]?.total ?? 0,
      limit,
      offset,
    };
  }

  async listInProgress(userId: string): Promise<ResumedAttempt[]> {
    const rows = await this.db.select<InProgressRow>(
      `SELECT a.id, a.user_id AS userId, a.test_id AS testId, a.test_version_id AS testVersionId,
              a.status, a.started_at AS startedAt, a.deadline_at AS deadlineAt,
              a.duration_seconds AS durationSeconds, a.submitted_at AS submittedAt,
              a.submitted_via AS submittedVia, a.time_taken_seconds AS timeTakenSeconds,
              a.paused_at AS pausedAt, a.paused_seconds AS pausedSeconds,
              a.current_question_index AS currentQuestionIndex,
              a.last_activity_at AS lastActivityAt, a.created_at AS createdAt,
              t.title AS testTitle, t.description AS testDescription, t.category AS testCategory,
              t.subject AS testSubject, t.difficulty AS testDifficulty, t.exam AS exam,
              t.tags_json AS testTagsJson, t.source_id AS testSourceId,
              t.archived_at AS testArchivedAt, t.created_at AS testCreatedAt,
              t.updated_at AS testUpdatedAt,
              v.version AS versionLatest, v.total_marks AS versionTotalMarks,
              v.question_count AS versionQuestionCount,
              v.duration_seconds AS versionDurationSeconds,
              v.passing_marks AS versionPassingMarks,
              (SELECT COUNT(*) FROM test_attempts x WHERE x.test_id = a.test_id AND x.user_id = a.user_id) AS attemptCount,
              (SELECT MAX(r.percentage) FROM attempt_results r WHERE r.test_id = a.test_id AND r.user_id = a.user_id) AS bestScore,
              EXISTS(SELECT 1 FROM test_imports i WHERE i.test_id = a.test_id AND i.imported_by = a.user_id) AS importedByCurrentUser
       FROM test_attempts a
       JOIN tests t ON t.id = a.test_id
       JOIN test_versions v ON v.id = a.test_version_id
       WHERE a.user_id = ? AND a.status = 'in_progress'
       ORDER BY a.last_activity_at DESC`,
      [userId],
    );
    return rows.map((row) => {
      const difficulty: Difficulty =
        row.testDifficulty === 'easy' || row.testDifficulty === 'hard'
          ? row.testDifficulty
          : 'medium';
      const exam: ExamCategory | null = isExamCategory(row.exam) ? row.exam : null;
      return {
        attempt: mapAttempt(row),
        test: {
          id: row.testId,
          sourceId: row.testSourceId,
          title: row.testTitle,
          description: row.testDescription,
          category: row.testCategory,
          subject: row.testSubject,
          difficulty,
          exam,
          tags: parseJson<string[]>(row.testTagsJson, []),
          archivedAt: row.testArchivedAt,
          latestVersion: row.versionLatest,
          totalQuestions: row.versionQuestionCount,
          durationSeconds: row.versionDurationSeconds,
          totalMarks: row.versionTotalMarks,
          passingMarks: row.versionPassingMarks,
          createdAt: row.testCreatedAt,
          updatedAt: row.testUpdatedAt,
          attemptCount: row.attemptCount,
          bestScore: nullableNumber(row.bestScore),
          importedByCurrentUser: Number((row as unknown as { importedByCurrentUser?: number }).importedByCurrentUser ?? 0) > 0,
        },
      };
    });
  }

  async getResult(attemptId: string, userId: string): Promise<AttemptResultRecord | null> {
    const rows = await this.db.select<ResultRow>(
      `${RESULT_SELECT} WHERE attempt_id = ? AND user_id = ?`,
      [attemptId, userId],
    );
    return rows[0] ? mapResult(rows[0]) : null;
  }

  async listResultDetails(userId: string): Promise<AttemptResultDetails[]> {
    const rows = await this.db.select<ResultDetailsRow>(
      `${RESULT_DETAILS_SELECT}
       WHERE r.user_id = ?
       ORDER BY r.created_at ASC, r.attempt_id ASC`,
      [userId],
    );
    return rows.map(mapResultDetails);
  }
}




