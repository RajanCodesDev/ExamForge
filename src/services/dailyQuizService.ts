import type {
  DailyQuizCacheEntry,
  DailyQuizRepository,
  TestRepository,
  UserRepository,
} from '@/data/repositories/interfaces';
import { isTargetPaper, type TargetPaper } from '@/domain/auth';
import {
  dailyQuizSourceId,
  dailyQuizToTestDefinition,
  isValidCalendarDate,
  localDateString,
  validateDailyQuizPayload,
  type DailyQuizPayload,
} from '@/domain/dailyQuiz';
import type { TestVersion } from '@/domain/entities';
import { AppError } from '@/domain/errors';
import { hashTestDefinition } from '@/lib/hash';
import { nowIso } from '@/lib/id';
import type { DailyQuizRemote, RemoteDailyQuizRecord } from './dailyQuizRemote';

export interface DailyQuizSectionSummary {
  id: string;
  title: string;
  description?: string;
  questionCount: number;
  totalMarks: number;
}

export interface DailyQuizView {
  date: string;
  paper: TargetPaper;
  title: string;
  testId: string;
  testVersionId: string;
  version: number;
  durationSeconds: number;
  totalQuestions: number;
  totalMarks: number;
  negativeMarks: number;
  sections: DailyQuizSectionSummary[];
  source: 'cloud' | 'cache';
  isToday: boolean;
  fetchedAt: string;
  uploadedAt: string | null;
}

export type DailyQuizUnavailableReason = 'not_published' | 'offline' | 'invalid';

export type DailyQuizLoadResult =
  | { status: 'ready'; quiz: DailyQuizView; notice: string | null }
  | {
      status: 'unavailable';
      date: string;
      paper: TargetPaper;
      reason: DailyQuizUnavailableReason;
      message: string;
    };

export interface LoadDailyQuizOptions {
  date?: string;
  paper?: TargetPaper;
}

function isInvalidDailyQuizError(error: unknown): boolean {
  return error instanceof AppError && error.code === 'daily_quiz_invalid';
}

/**
 * Loads the externally generated Daily Quiz for a profile's selected paper. The cloud
 * payload is validated, converted into a normal immutable test definition, and cached
 * locally as a standalone test/version. If the network is unavailable, the cached copy
 * is used so the exam engine can still start, resume, and score attempts offline.
 */
export class DailyQuizService {
  constructor(
    private readonly quizzes: DailyQuizRepository,
    private readonly tests: TestRepository,
    private readonly users: UserRepository,
    private readonly remote: DailyQuizRemote | null,
  ) {}

  async loadForUser(
    userId: string,
    options: LoadDailyQuizOptions = {},
  ): Promise<DailyQuizLoadResult> {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('Sign in to a profile first', 'forbidden');

    const date = options.date ?? localDateString();
    if (!isValidCalendarDate(date)) {
      throw new AppError('Choose a valid quiz date', 'validation');
    }
    const paper = options.paper ?? user.targetPaper ?? 'ASRB Prelims';
    if (!isTargetPaper(paper)) {
      throw new AppError('Choose ASRB Prelims or ASRB Mains', 'validation');
    }

    let remoteError: unknown = null;
    if (this.remote?.isConfigured()) {
      try {
        const record = await this.remote.fetchDailyQuiz(date, paper);
        if (record) {
          const quiz = await this.materializeFromRemote(userId, record, date, paper);
          return { status: 'ready', quiz, notice: null };
        }
        const exact = await this.cachedView(date, paper, date);
        if (exact) {
          return {
            status: 'ready',
            quiz: exact,
            notice: "Showing your saved copy of today's Daily Quiz.",
          };
        }
        return {
          status: 'unavailable',
          date,
          paper,
          reason: 'not_published',
          message: "Today's Daily Quiz has not been published yet. Check back later.",
        };
      } catch (error) {
        remoteError = error;
      }
    }

    const exact = await this.cachedView(date, paper, date);
    if (exact) {
      return {
        status: 'ready',
        quiz: exact,
        notice: remoteError
          ? "The Daily Quiz server is unreachable. Showing your saved copy of today's paper."
          : "Daily Quiz is offline. Showing your saved copy of today's paper.",
      };
    }

    const latest = await this.quizzes.getLatestCache(paper);
    if (latest) {
      const view = await this.buildCachedView(latest, date);
      if (view) {
        return {
          status: 'ready',
          quiz: view,
          notice: `Showing the latest downloaded Daily Quiz from ${latest.date}.`,
        };
      }
    }

    if (isInvalidDailyQuizError(remoteError)) {
      return {
        status: 'unavailable',
        date,
        paper,
        reason: 'invalid',
        message: 'The published Daily Quiz could not be read. Please try again later.',
      };
    }
    if (remoteError || this.remote?.isConfigured()) {
      return {
        status: 'unavailable',
        date,
        paper,
        reason: 'offline',
        message: "Could not load today's Daily Quiz. Check your connection and try again.",
      };
    }
    return {
      status: 'unavailable',
      date,
      paper,
      reason: 'offline',
      message:
        "Daily Quiz is not available offline yet. Connect to the internet to download today's paper.",
    };
  }

  private async cachedView(
    requestedDate: string,
    paper: TargetPaper,
    cacheDate: string,
  ): Promise<DailyQuizView | null> {
    const entry = await this.quizzes.getCache(cacheDate, paper);
    return entry ? this.buildCachedView(entry, requestedDate) : null;
  }

  private async buildCachedView(
    entry: DailyQuizCacheEntry,
    requestedDate: string,
  ): Promise<DailyQuizView | null> {
    try {
      const version = await this.tests.getVersionById(entry.testVersionId);
      if (!version || version.testId !== entry.testId) return null;
      return this.buildView({
        date: entry.date,
        paper: entry.paper,
        version,
        source: 'cache',
        isToday: entry.date === requestedDate,
        fetchedAt: entry.fetchedAt,
        uploadedAt: null,
      });
    } catch {
      return null;
    }
  }

  private async materializeFromRemote(
    userId: string,
    record: RemoteDailyQuizRecord,
    requestedDate: string,
    requestedPaper: TargetPaper,
  ): Promise<DailyQuizView> {
    const validation = validateDailyQuizPayload(record.payload);
    if (!validation.ok) {
      const first = validation.errors[0];
      throw new AppError(
        `The published Daily Quiz is invalid${first ? `: ${first.path} ${first.message}` : ''}`,
        'daily_quiz_invalid',
      );
    }
    const payload = validation.value;
    if (
      payload.date !== requestedDate ||
      payload.paper !== requestedPaper ||
      record.date !== requestedDate ||
      record.paper !== requestedPaper
    ) {
      throw new AppError(
        'The published Daily Quiz does not match the requested date and paper',
        'daily_quiz_invalid',
      );
    }

    const sourceId = dailyQuizSourceId(payload.date, payload.paper);
    const existing = await this.tests.findSummaryBySourceId('', sourceId);
    const latest = existing ? await this.tests.getLatestVersion(existing.id) : null;

    if (latest) {
      const candidate = dailyQuizToTestDefinition(payload, { version: latest.version });
      const candidateHash = await hashTestDefinition(candidate);
      if (candidateHash === latest.contentHash) {
        const fetchedAt = nowIso();
        await this.quizzes.saveCache({
          date: payload.date,
          paper: payload.paper,
          testId: latest.testId,
          testVersionId: latest.id,
          revision: latest.version,
          fetchedAt,
        });
        return this.buildView({
          date: payload.date,
          paper: payload.paper,
          version: latest,
          source: 'cloud',
          isToday: true,
          fetchedAt,
          uploadedAt: record.uploadedAt,
        });
      }
    }

    const targetVersion = latest
      ? record.revision > latest.version
        ? record.revision
        : latest.version + 1
      : Math.max(1, record.revision);
    const definition = dailyQuizToTestDefinition(payload, { version: targetVersion });
    const contentHash = await hashTestDefinition(definition);
    const fetchedAt = nowIso();
    const outcome = await this.tests.materializeStandaloneDefinition({
      definition,
      contentHash,
      importedBy: userId,
      warnings: [],
      createdAt: fetchedAt,
    });
    const version = await this.tests.getVersionById(outcome.testVersionId);
    if (!version) throw new AppError('The Daily Quiz could not be stored', 'daily_quiz_store_failed');
    await this.quizzes.saveCache({
      date: payload.date,
      paper: payload.paper,
      testId: outcome.testId,
      testVersionId: outcome.testVersionId,
      revision: outcome.version,
      fetchedAt,
    });
    return this.buildView({
      date: payload.date,
      paper: payload.paper,
      version,
      source: 'cloud',
      isToday: true,
      fetchedAt,
      uploadedAt: record.uploadedAt,
    });
  }

  private buildView(input: {
    date: string;
    paper: TargetPaper;
    version: TestVersion;
    source: 'cloud' | 'cache';
    isToday: boolean;
    fetchedAt: string;
    uploadedAt: string | null;
  }): DailyQuizView {
    const definition = input.version.definition;
    return {
      date: input.date,
      paper: input.paper,
      title: definition.title,
      testId: input.version.testId,
      testVersionId: input.version.id,
      version: input.version.version,
      durationSeconds: input.version.durationSeconds,
      totalQuestions: input.version.questionCount,
      totalMarks: input.version.totalMarks,
      negativeMarks: definition.negativeMarking.marks,
      sections: definition.sections.map((section) => ({
        id: section.id,
        title: section.title,
        description: section.description,
        questionCount: section.questions.length,
        totalMarks: section.questions.reduce((sum, question) => sum + question.marks, 0),
      })),
      source: input.source,
      isToday: input.isToday,
      fetchedAt: input.fetchedAt,
      uploadedAt: input.uploadedAt,
    };
  }
}

export type { DailyQuizPayload };
