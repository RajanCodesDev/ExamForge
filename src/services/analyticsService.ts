import type { AttemptRepository, TestRepository } from '@/data/repositories/interfaces';
import {
  aggregateSubjects,
  aggregateTimePerTest,
  aggregateTopics,
  answerAccuracy,
  averageAttemptAccuracy,
  averageAttemptPercentage,
  buildProgress,
  buildScoreDistribution,
  roundMetric,
  sumOutcomes,
  weightedPercentage,
  type AttemptMetricDetails,
  type OutcomeTotals,
  type ProgressSummary,
  type ScoreBucket,
  type SubjectPerformance,
  type TimePerTest,
  type WeakTopic,
} from '@/domain/analytics';
import type {
  AttemptHistoryItem,
  AttemptResultDetails,
  ResumedAttempt,
  TestSummary,
} from '@/domain/entities';
import { formatDate } from '@/lib/format';

export interface TrendPoint {
  attemptId: string;
  label: string;
  date: string;
  percentage: number;
  accuracy: number;
  testTitle: string;
  testVersion: number;
  totalScore: number;
  maxScore: number;
  timeTakenSeconds: number;
  deltaPercentage: number | null;
}

export interface DashboardData {
  testCount: number;
  completedTestCount: number;
  attemptCount: number;
  completedCount: number;
  averagePercentage: number;
  weightedPercentage: number;
  highestPercentage: number;
  accuracy: number;
  averageAttemptAccuracy: number;
  scoreTrend: TrendPoint[];
  recentAttempts: AttemptHistoryItem[];
  resumeAttempts: ResumedAttempt[];
  weakTopics: WeakTopic[];
  subjectPerformance: SubjectPerformance[];
}

export interface AnalyticsFilter {
  testId?: string;
  from?: string;
  to?: string;
}

export interface AnalyticsData {
  attemptCount: number;
  averagePercentage: number;
  weightedPercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  accuracy: number;
  averageAttemptAccuracy: number;
  totals: OutcomeTotals;
  totalTimeSeconds: number;
  scoreTrend: TrendPoint[];
  accuracyTrend: TrendPoint[];
  attempts: TrendPoint[];
  subjectPerformance: SubjectPerformance[];
  weakTopics: WeakTopic[];
  timePerTest: TimePerTest[];
  scoreDistribution: ScoreBucket[];
  progress: ProgressSummary;
  tests: TestSummary[];
}

function buildTrendPoints(results: readonly AttemptResultDetails[]): TrendPoint[] {
  return results.map((result, index) => {
    const previous = index > 0 ? results[index - 1] : undefined;
    return {
      attemptId: result.attemptId,
      label: formatDate(result.createdAt),
      date: result.createdAt,
      percentage: result.percentage,
      accuracy: result.accuracy,
      testTitle: result.testTitle,
      testVersion: result.testVersion,
      totalScore: result.totalScore,
      maxScore: result.maxScore,
      timeTakenSeconds: result.timeTakenSeconds,
      deltaPercentage:
        previous === undefined
          ? null
          : roundMetric(result.percentage - previous.percentage),
    };
  });
}

/** The repository pages by start time; the dashboard presents the five most recently
 * submitted results instead. Sorting five rows is cheaper than a second ordering query. */
function sortRecentAttempts(history: readonly AttemptHistoryItem[]): AttemptHistoryItem[] {
  return history.slice().sort((a, b) => {
    const aTime = a.submittedAt ? Date.parse(a.submittedAt) : Number.NEGATIVE_INFINITY;
    const bTime = b.submittedAt ? Date.parse(b.submittedAt) : Number.NEGATIVE_INFINITY;
    if (aTime !== bTime) return bTime - aTime;
    return b.attemptId.localeCompare(a.attemptId);
  });
}

/**
 * Date inputs are calendar days in the user's local timezone. `new Date(year, month,
 * day)` creates local midnight, so a result submitted late in the day is not shifted
 * out of the selected range by UTC conversion.
 */
function localDateBoundary(value: string | undefined, endOfDay: boolean): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function filterResults(
  results: readonly AttemptResultDetails[],
  filter: AnalyticsFilter,
): AttemptResultDetails[] {
  const from = localDateBoundary(filter.from, false);
  const to = localDateBoundary(filter.to, true);
  const hasDateFilter = from !== null || to !== null;

  return results.filter((result) => {
    if (filter.testId && result.testId !== filter.testId) return false;
    if (!hasDateFilter) return true;
    const submitted = Date.parse(result.createdAt);
    if (!Number.isFinite(submitted)) return false;
    if (from !== null && submitted < from) return false;
    if (to !== null && submitted > to) return false;
    return true;
  });
}



export class AnalyticsService {
  constructor(
    private readonly tests: TestRepository,
    private readonly attempts: AttemptRepository,
  ) {}

  async dashboard(userId: string): Promise<DashboardData> {
    const [tests, results, resumeAttempts, recentPage, allAttempts] = await Promise.all([
      this.tests.list(userId),
      this.attempts.listResultDetails(userId),
      this.attempts.listInProgress(userId),
      this.attempts.listHistoryPage(userId, { status: 'submitted', limit: 5 }),
      this.attempts.listHistoryPage(userId, { limit: 1 }),
    ]);
    const trend = buildTrendPoints(results);
    const percentages = results.map((result) => result.percentage);
    const ownActiveTests = tests.filter((test) => test.importedByCurrentUser);

    return {
      testCount: ownActiveTests.length,
      completedTestCount: new Set(results.map((result) => result.testId)).size,
      attemptCount: allAttempts.total,
      completedCount: results.length,
      averagePercentage: averageAttemptPercentage(results),
      weightedPercentage: weightedPercentage(results),
      highestPercentage: percentages.length > 0 ? Math.max(...percentages) : 0,
      accuracy: answerAccuracy(results),
      averageAttemptAccuracy: averageAttemptAccuracy(results),
      scoreTrend: trend.slice(-20),
      recentAttempts: sortRecentAttempts(recentPage.items),
      resumeAttempts,
      weakTopics: aggregateTopics(results).slice(0, 5),
      subjectPerformance: aggregateSubjects(results),
    };
  }

  async analytics(userId: string, filter: AnalyticsFilter = {}): Promise<AnalyticsData> {
    const [tests, allResults] = await Promise.all([
      this.tests.list(userId, { includeArchived: true }),
      this.attempts.listResultDetails(userId),
    ]);
    const ownTests = tests.filter((test) => test.importedByCurrentUser);
    const results = filterResults(allResults, filter);
    const trend = buildTrendPoints(results);
    const percentages = results.map((result) => result.percentage);
    const totals = sumOutcomes(results);

    return {
      attemptCount: results.length,
      averagePercentage: averageAttemptPercentage(results),
      weightedPercentage: weightedPercentage(results),
      highestPercentage: percentages.length > 0 ? Math.max(...percentages) : 0,
      lowestPercentage: percentages.length > 0 ? Math.min(...percentages) : 0,
      accuracy: answerAccuracy(results),
      averageAttemptAccuracy: averageAttemptAccuracy(results),
      totals,
      totalTimeSeconds: results.reduce((sum, result) => sum + result.timeTakenSeconds, 0),
      scoreTrend: trend.slice(-20),
      accuracyTrend: trend.slice(-20),
      attempts: trend,
      subjectPerformance: aggregateSubjects(results),
      weakTopics: aggregateTopics(results).slice(0, 8),
      timePerTest: aggregateTimePerTest(results),
      scoreDistribution: buildScoreDistribution(results),
      progress: buildProgress(results),
      tests: ownTests,
    };
  }

  async subjects(): Promise<string[]> {
    return this.tests.listSubjects();
  }

  async testsForUser(userId: string): Promise<TestSummary[]> {
    return this.tests.list(userId, { includeArchived: true });
  }
}

export type {
  AttemptMetricDetails,
  OutcomeTotals,
  ProgressSummary,
  ScoreBucket,
  SubjectPerformance,
  TimePerTest,
  WeakTopic,
};
