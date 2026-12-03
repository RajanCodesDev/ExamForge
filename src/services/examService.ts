import type {
  AttemptHistoryPage,
  AttemptHistoryQuery,
  AttemptRepository,
  TestRepository,
} from '@/data/repositories/interfaces';
import type {
  AttemptHistoryItem,
  AttemptResultRecord,
  AttemptWithContext,
  ResumedAttempt,
  TestVersion,
  User,
} from '@/domain/entities';
import { AlreadySubmittedError, AppError, NotFoundError } from '@/domain/errors';
import { aggregateAttemptResult } from '@/domain/scoring';
import {
  buildResultExport,
  resultExportFileName,
  serialiseResultExport,
  type ResultExport,
} from '@/domain/resultExport';
import { buildQuestionSnapshots } from '@/domain/test/snapshots';
import { createDeadlineIso, timeTakenSeconds } from '@/domain/timer';
import { isoAt, nowIso, uuid } from '@/lib/id';

export interface StartAttemptResult {
  attemptId: string;
  resumed: boolean;
}

export interface SaveAnswerInput {
  userId: string;
  attemptId: string;
  sourceQuestionId: string;
  answer: unknown;
  isMarked: boolean;
  isVisited: boolean;
  currentQuestionIndex: number;
}

export class ExamService {
  constructor(
    private readonly tests: TestRepository,
    private readonly attempts: AttemptRepository,
  ) {}

  async startOrResume(userId: string, testId: string): Promise<StartAttemptResult> {
    const existing = await this.attempts.findInProgress(userId, testId);
    if (existing) return { attemptId: existing.id, resumed: true };

    const summary = await this.tests.getSummary(userId, testId);
    if (!summary) throw new NotFoundError('That test no longer exists');
    if (summary.archivedAt) throw new AppError('Archived tests cannot be started', 'test_archived');

    const version = await this.tests.getLatestVersion(testId);
    if (!version) throw new NotFoundError('That test has no version to run');

    const snapshots = buildQuestionSnapshots(version.definition);
    if (snapshots.length === 0) throw new AppError('That test has no questions', 'test_empty');

    const questionIds = new Map(
      (await this.tests.listQuestionIds(version.id)).map((row) => [row.sourceId, row.id]),
    );
    const now = Date.now();
    const startedAt = isoAt(now);
    const deadlineAt = createDeadlineIso(now, version.durationSeconds);
    const attemptId = uuid();

    const answers = snapshots.map((snapshot, position) => {
      const questionId = questionIds.get(snapshot.id);
      if (!questionId) {
        throw new AppError(
          `Question "${snapshot.id}" is missing from the imported test`,
          'question_missing',
        );
      }
      return {
        id: uuid(),
        attemptId,
        questionId,
        position,
        answer: null,
        isMarked: false,
        isVisited: position === 0,
        questionSnapshot: snapshot,
        updatedAt: startedAt,
      };
    });

    await this.attempts.create(
      {
        id: attemptId,
        userId,
        testId,
        testVersionId: version.id,
        status: 'in_progress',
        startedAt,
        deadlineAt,
        durationSeconds: version.durationSeconds,
        submittedAt: null,
        submittedVia: null,
        timeTakenSeconds: null,
        currentQuestionIndex: 0,
        lastActivityAt: startedAt,
        createdAt: startedAt,
      },
      answers,
    );

    return { attemptId, resumed: false };
  }

  async getAttempt(userId: string, attemptId: string): Promise<AttemptWithContext> {
    const context = await this.attempts.getContext(attemptId, userId);
    if (!context) throw new NotFoundError('That attempt could not be found');
    return context;
  }

  async saveAnswer(input: SaveAnswerInput): Promise<void> {
    const answerJson = input.answer === null || input.answer === undefined
      ? null
      : JSON.stringify(input.answer);
    try {
      await this.attempts.saveProgress({
        attemptId: input.attemptId,
        userId: input.userId,
        sourceQuestionId: input.sourceQuestionId,
        answerJson,
        isMarked: input.isMarked,
        isVisited: input.isVisited,
        currentQuestionIndex: input.currentQuestionIndex,
        updatedAt: nowIso(),
      });
    } catch (error) {
      // A debounced save can land just after the timer or the user submits. The
      // submission is final, so the guarded write rejects it; that is not a failure
      // the student should see. Every other error still propagates.
      if (!(error instanceof AlreadySubmittedError)) throw error;
    }
  }

  async submit(
    userId: string,
    attemptId: string,
    via: 'manual' | 'timer',
    nowMs: number = Date.now(),
  ): Promise<AttemptResultRecord> {
    const context = await this.getAttempt(userId, attemptId);
    if (context.attempt.status === 'submitted') {
      const existing = await this.attempts.getResult(attemptId, userId);
      if (existing) return existing;
      throw new AppError('Submitted attempt has no result record', 'result_missing');
    }
    if (context.attempt.status === 'abandoned') {
      throw new AppError('Abandoned attempts cannot be submitted', 'attempt_abandoned');
    }

    const responses: Record<string, unknown> = {};
    for (const answer of context.answers) {
      responses[answer.questionSnapshot.id] = answer.answer;
    }
    const taken = timeTakenSeconds(context.attempt.startedAt, context.attempt.durationSeconds, nowMs);
    const computation = aggregateAttemptResult(context.questions, responses, taken);
    const result: AttemptResultRecord = {
      id: uuid(),
      attemptId,
      userId,
      testId: context.attempt.testId,
      testVersionId: context.attempt.testVersionId,
      totalScore: computation.totalScore,
      maxScore: computation.maxScore,
      percentage: computation.percentage,
      correctCount: computation.correctCount,
      incorrectCount: computation.incorrectCount,
      unansweredCount: computation.unansweredCount,
      accuracy: computation.accuracy,
      timeTakenSeconds: computation.timeTakenSeconds,
      sectionStats: computation.sectionStats,
      topicStats: computation.topicStats,
      questionResults: computation.questionResults,
      createdAt: isoAt(nowMs),
    };

    try {
      await this.attempts.submit(attemptId, userId, {
        result,
        submittedAt: result.createdAt,
        submittedVia: via,
        timeTakenSeconds: taken,
      });
      return result;
    } catch (error) {
      if (error instanceof AlreadySubmittedError) {
        const existing = await this.attempts.getResult(attemptId, userId);
        if (existing) return existing;
      }
      throw error;
    }
  }

  async getResult(userId: string, attemptId: string): Promise<AttemptResultRecord> {
    const result = await this.attempts.getResult(attemptId, userId);
    if (!result) throw new NotFoundError('That result could not be found');
    return result;
  }

  /**
   * Builds a validated, versioned export from the immutable attempt snapshot. The
   * current `tests` row is never consulted, so a later test update cannot rewrite a
   * historical result.
   */
  async exportResult(
    userId: string,
    attemptId: string,
    user: Pick<User, 'username' | 'profileCode'>,
    appVersion: string,
  ): Promise<{ payload: ResultExport; json: string; fileName: string }> {
    const [context, result] = await Promise.all([
      this.getAttempt(userId, attemptId),
      this.getResult(userId, attemptId),
    ]);
    const payload = buildResultExport({ context, result, user, appVersion });
    return {
      payload,
      json: serialiseResultExport(payload),
      fileName: resultExportFileName(payload),
    };
  }

  async history(userId: string): Promise<AttemptHistoryItem[]> {
    return this.attempts.listHistory(userId);
  }

  async historyPage(
    userId: string,
    query: AttemptHistoryQuery = {},
  ): Promise<AttemptHistoryPage> {
    return this.attempts.listHistoryPage(userId, query);
  }

  async resumable(userId: string): Promise<ResumedAttempt[]> {
    return this.attempts.listInProgress(userId);
  }

  async latestVersion(testId: string): Promise<TestVersion | null> {
    return this.tests.getLatestVersion(testId);
  }
}
