import type { RpcClient } from '@/data/rpcClient';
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
import { parseJson, requireJson, toBoolean, nullableNumber, nullableString } from './rows';

function mapAttempt(row: Record<string, unknown>): Attempt {
  const status: AttemptStatus =
    row.status === 'submitted' || row.status === 'abandoned' ? (row.status as AttemptStatus) : 'in_progress';
  const submittedVia: SubmissionReason | null =
    row.submittedVia === 'manual' || row.submittedVia === 'timer' ? (row.submittedVia as SubmissionReason) : null;
  return {
    id: String(row.id),
    userId: String(row.userId),
    testId: String(row.testId),
    testVersionId: String(row.testVersionId),
    status,
    startedAt: String(row.startedAt),
    deadlineAt: String(row.deadlineAt),
    durationSeconds: Number(row.durationSeconds),
    submittedAt: (row.submittedAt as string | null) ?? null,
    submittedVia,
    timeTakenSeconds: row.timeTakenSeconds === null || row.timeTakenSeconds === undefined ? null : Number(row.timeTakenSeconds),
    pausedAt: (row.pausedAt as string | null) ?? null,
    pausedSeconds: Number(row.pausedSeconds ?? 0),
    currentQuestionIndex: Number(row.currentQuestionIndex ?? 0),
    lastActivityAt: String(row.lastActivityAt),
    createdAt: String(row.createdAt),
  };
}

function mapAnswer(row: Record<string, unknown>, attemptId: string): AttemptAnswer {
  return {
    id: String(row.id),
    attemptId,
    questionId: String(row.questionId),
    position: Number(row.position),
    answer: parseJson<unknown>(row.answer, null),
    isMarked: toBoolean(row.isMarked),
    isVisited: toBoolean(row.isVisited),
    questionSnapshot: requireJson<QuestionSnapshot>(row.questionSnapshot, 'question snapshot'),
    updatedAt: String(row.updatedAt),
  };
}

function mapVersion(row: Record<string, unknown>): TestVersion {
  const raw = requireJson<unknown>(row.definition, 'test definition');
  const parsed = testDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Stored test definition is invalid: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
  }
  return {
    id: String(row.id),
    testId: String(row.testId),
    version: Number(row.version),
    contentHash: String(row.contentHash),
    definition: parsed.data,
    totalMarks: Number(row.totalMarks),
    questionCount: Number(row.questionCount),
    durationSeconds: Number(row.durationSeconds),
    importedBy: String(row.importedBy),
    createdAt: String(row.createdAt),
  };
}

function mapSummary(row: Record<string, unknown>): TestSummary {
  const difficulty: Difficulty =
    row.difficulty === 'easy' || row.difficulty === 'hard' ? (row.difficulty as Difficulty) : 'medium';
  const exam: ExamCategory | null = isExamCategory(row.exam) ? (row.exam as ExamCategory) : null;
  return {
    id: String(row.id),
    sourceId: String(row.sourceId),
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category),
    subject: String(row.subject),
    difficulty,
    exam,
    tags: parseJson<string[]>(row.tags ?? row.tagsJson, []),
    archivedAt: (row.archivedAt as string | null) ?? null,
    latestVersion: Number(row.latestVersion ?? row.version ?? 1),
    totalQuestions: Number(row.totalQuestions ?? 0),
    durationSeconds: Number(row.durationSeconds ?? 0),
    totalMarks: Number(row.totalMarks ?? 0),
    passingMarks: Number(row.passingMarks ?? 0),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    attemptCount: Number(row.attemptCount ?? 0),
    bestScore: row.bestScore === null || row.bestScore === undefined ? null : Number(row.bestScore),
    importedByCurrentUser:
      typeof row.importedByCurrentUser === 'boolean'
        ? row.importedByCurrentUser
        : Number(row.importedByCurrentUser ?? 0) > 0,
  };
}

function mapResult(row: Record<string, unknown>): AttemptResultRecord {
  return {
    id: String(row.id),
    attemptId: String(row.attemptId),
    userId: String(row.userId),
    testId: String(row.testId),
    testVersionId: String(row.testVersionId),
    totalScore: Number(row.totalScore),
    maxScore: Number(row.maxScore),
    percentage: Number(row.percentage),
    correctCount: Number(row.correctCount),
    incorrectCount: Number(row.incorrectCount),
    unansweredCount: Number(row.unansweredCount),
    accuracy: Number(row.accuracy),
    timeTakenSeconds: Number(row.timeTakenSeconds),
    sectionStats: requireJson(row.sectionStats, 'section statistics'),
    topicStats: requireJson(row.topicStats, 'topic statistics'),
    questionResults: requireJson(row.questionResults, 'question results'),
    createdAt: String(row.createdAt),
  };
}

function mapHistoryRow(row: Record<string, unknown>): AttemptHistoryItem {
  const status: AttemptStatus =
    row.status === 'submitted' || row.status === 'abandoned' ? (row.status as AttemptStatus) : 'in_progress';
  return {
    attemptId: String(row.attemptId),
    testId: String(row.testId),
    testTitle: String(row.testTitle),
    subject: String(row.subject),
    testVersion: Number(row.testVersion),
    status,
    totalScore: nullableNumber(row.totalScore),
    maxScore: nullableNumber(row.maxScore),
    percentage: nullableNumber(row.percentage),
    accuracy: nullableNumber(row.accuracy),
    timeTakenSeconds: nullableNumber(row.timeTakenSeconds),
    submittedAt: nullableString(row.submittedAt),
    startedAt: String(row.startedAt),
  };
}

export class SupabaseAttemptRepository implements AttemptRepository {
  constructor(private readonly rpc: RpcClient) {}

  async findInProgress(userId: string, testId?: string): Promise<Attempt | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_attempt_find_in_progress', {
      p_user_id: userId,
      p_test_id: testId || null,
    });
    if (!row) return null;
    return mapAttempt(row);
  }

  async create(attempt: Attempt, answers: AttemptAnswer[]): Promise<void> {
    await this.rpc.rpc('app_attempt_create', {
      p_attempt: {
        id: attempt.id,
        userId: attempt.userId,
        testId: attempt.testId,
        testVersionId: attempt.testVersionId,
        status: attempt.status,
        startedAt: attempt.startedAt,
        deadlineAt: attempt.deadlineAt,
        durationSeconds: attempt.durationSeconds,
        pausedAt: attempt.pausedAt,
        pausedSeconds: attempt.pausedSeconds,
        currentQuestionIndex: attempt.currentQuestionIndex,
        lastActivityAt: attempt.lastActivityAt,
        createdAt: attempt.createdAt,
      },
      p_answers: answers.map((answer) => ({
        id: answer.id,
        questionId: answer.questionId,
        position: answer.position,
        isMarked: answer.isMarked,
        isVisited: answer.isVisited,
        questionSnapshot: answer.questionSnapshot,
      })),
    });
  }

  async getById(attemptId: string, userId: string): Promise<Attempt | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_attempt_get_by_id', {
      p_attempt_id: attemptId,
      p_user_id: userId,
    });
    if (!row) return null;
    return mapAttempt(row);
  }

  async getContext(attemptId: string, userId: string): Promise<AttemptWithContext | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_attempt_get_context', {
      p_attempt_id: attemptId,
      p_user_id: userId,
    });
    if (!row || !row.attempt) return null;
    const attempt = mapAttempt(row.attempt as Record<string, unknown>);
    const test = mapSummary(row.test as Record<string, unknown>);
    const testVersion = mapVersion(row.testVersion as Record<string, unknown>);
    const answers = (Array.isArray(row.answers) ? row.answers : []).map((a) =>
      mapAnswer(a as Record<string, unknown>, attemptId),
    );
    return {
      attempt,
      test,
      testVersion,
      questions: answers.map((a) => a.questionSnapshot),
      answers,
    };
  }

  async saveProgress(input: SaveProgressInput): Promise<void> {
    const result = await this.rpc.rpc<Record<string, unknown>>('app_attempt_save_progress', {
      p_attempt_id: input.attemptId,
      p_user_id: input.userId,
      p_source_question_id: input.sourceQuestionId,
      p_answer_json: input.answerJson === null ? null : JSON.parse(input.answerJson),
      p_is_marked: input.isMarked,
      p_is_visited: input.isVisited,
      p_current_question_index: input.currentQuestionIndex,
      p_updated_at: input.updatedAt,
    });
    const answerChanges = Number(result?.answerChanges ?? 0);
    const attemptChanges = Number(result?.attemptChanges ?? 0);
    if (answerChanges === 0 || attemptChanges === 0) throw new AlreadySubmittedError();
  }

  async pause(attemptId: string, userId: string, pausedAt: string): Promise<boolean> {
    const res = await this.rpc.rpc<number>('app_attempt_pause', {
      p_attempt_id: attemptId,
      p_user_id: userId,
      p_paused_at: pausedAt,
    });
    return Number(res ?? 0) > 0;
  }

  async resume(input: ResumeAttemptInput): Promise<boolean> {
    const res = await this.rpc.rpc<number>('app_attempt_resume', {
      p_attempt_id: input.attemptId,
      p_user_id: input.userId,
      p_expected_paused_at: input.expectedPausedAt,
      p_deadline_at: input.deadlineAt,
      p_paused_seconds: input.pausedSeconds,
      p_resumed_at: input.resumedAt,
    });
    return Number(res ?? 0) > 0;
  }

  async extendTime(input: ExtendAttemptTimeInput): Promise<boolean> {
    const res = await this.rpc.rpc<number>('app_attempt_extend_time', {
      p_attempt_id: input.attemptId,
      p_user_id: input.userId,
      p_deadline_at: input.deadlineAt,
      p_duration_seconds: input.durationSeconds,
      p_extended_at: input.extendedAt,
    });
    return Number(res ?? 0) > 0;
  }

  async submit(attemptId: string, userId: string, input: SubmitAttemptInput): Promise<void> {
    const result = await this.rpc.rpc<Record<string, unknown>>('app_attempt_submit', {
      p_attempt_id: attemptId,
      p_user_id: userId,
      p_result: input.result,
      p_submitted_at: input.submittedAt,
      p_submitted_via: input.submittedVia,
      p_time_taken_seconds: input.timeTakenSeconds,
    });
    const resultChanges = Number(result?.resultChanges ?? 0);
    const attemptChanges = Number(result?.attemptChanges ?? 0);
    if (resultChanges === 0 || attemptChanges === 0) throw new AlreadySubmittedError();
  }

  async listHistory(userId: string): Promise<AttemptHistoryItem[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_attempt_list_history', { p_user_id: userId });
    return (Array.isArray(rows) ? rows : []).map((row) => mapHistoryRow(row as Record<string, unknown>));
  }

  async listHistoryPage(userId: string, query: AttemptHistoryQuery = {}): Promise<AttemptHistoryPage> {
    const result = await this.rpc.rpc<Record<string, unknown>>('app_attempt_list_history_page', {
      p_user_id: userId,
      p_status: query.status || null,
      p_search: query.search?.trim() || null,
      p_limit: query.limit ?? 25,
      p_offset: query.offset ?? 0,
    });
    const items = (Array.isArray(result?.items) ? result.items : []).map((row) =>
      mapHistoryRow(row as Record<string, unknown>),
    );
    return {
      items,
      total: Number(result?.total ?? 0),
      limit: Number(result?.limit ?? query.limit ?? 25),
      offset: Number(result?.offset ?? query.offset ?? 0),
    };
  }

  async listInProgress(userId: string): Promise<ResumedAttempt[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_attempt_list_in_progress', { p_user_id: userId });
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        attempt: mapAttempt(r.attempt as Record<string, unknown>),
        test: mapSummary(r.test as Record<string, unknown>),
      };
    });
  }

  async getResult(attemptId: string, userId: string): Promise<AttemptResultRecord | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_attempt_get_result', {
      p_attempt_id: attemptId,
      p_user_id: userId,
    });
    if (!row) return null;
    return mapResult(row);
  }

  async listResultDetails(userId: string): Promise<AttemptResultDetails[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_attempt_list_result_details', { p_user_id: userId });
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const r = row as Record<string, unknown>;
      const base = mapResult(r);
      return {
        ...base,
        testTitle: String(r.testTitle),
        subject: String(r.subject),
        testVersion: Number(r.testVersion),
      };
    });
  }
}

export { SupabaseAttemptRepository as SqliteAttemptRepository };
export { SupabaseAttemptRepository as PostgresAttemptRepository };