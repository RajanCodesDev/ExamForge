import type { AttemptRepository, TestRepository } from '@/data/repositories/interfaces';
import type { AttemptHistoryItem, AttemptResultRecord, ResumedAttempt, TestSummary } from '@/domain/entities';
import { formatDate } from '@/lib/format';

export interface TrendPoint {
  attemptId: string;
  label: string;
  date: string;
  percentage: number;
  accuracy: number;
  testTitle: string;
}

export interface WeakTopic {
  topic: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  accuracy: number;
}

export interface DashboardData {
  testCount: number;
  attemptCount: number;
  completedCount: number;
  averagePercentage: number;
  highestPercentage: number;
  averageAccuracy: number;
  scoreTrend: TrendPoint[];
  recentAttempts: AttemptHistoryItem[];
  resumeAttempts: ResumedAttempt[];
  weakTopics: WeakTopic[];
}

export interface AnalyticsFilter {
  testId?: string;
  from?: string;
  to?: string;
}

export interface SubjectPerformance {
  subject: string;
  attempts: number;
  averagePercentage: number;
  accuracy: number;
}

export interface AnalyticsData {
  attemptCount: number;
  averagePercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  averageAccuracy: number;
  totalTimeSeconds: number;
  scoreTrend: TrendPoint[];
  accuracyTrend: TrendPoint[];
  subjectPerformance: SubjectPerformance[];
  weakTopics: WeakTopic[];
  tests: TestSummary[];
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
}

function fromDateIso(value: string | undefined, endOfDay = false): string | null {
  if (!value) return null;
  const suffix = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
  const parsed = new Date(`${value}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function filterResults(
  results: AttemptResultRecord[],
  filter: AnalyticsFilter,
): AttemptResultRecord[] {
  const from = fromDateIso(filter.from);
  const to = fromDateIso(filter.to, true);
  return results.filter((result) => {
    if (filter.testId && result.testId !== filter.testId) return false;
    if (from && result.createdAt < from) return false;
    if (to && result.createdAt > to) return false;
    return true;
  });
}

function aggregateWeakTopics(results: AttemptResultRecord[]): WeakTopic[] {
  const map = new Map<string, Omit<WeakTopic, 'accuracy'>>();
  for (const result of results) {
    for (const topic of result.topicStats) {
      const current = map.get(topic.topic) ?? {
        topic: topic.topic,
        total: 0,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
      };
      current.total += topic.total;
      current.correct += topic.correct;
      current.incorrect += topic.incorrect;
      current.unanswered += topic.unanswered;
      map.set(topic.topic, current);
    }
  }
  return [...map.values()]
    .map((topic) => ({
      ...topic,
      accuracy: topic.total > 0 ? Math.round((topic.correct / topic.total) * 10000) / 100 : 0,
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
}

function buildTrends(
  results: AttemptResultRecord[],
  titles: Map<string, string>,
): { scoreTrend: TrendPoint[]; accuracyTrend: TrendPoint[] } {
  const points = results.slice(-20).map((result) => ({
    attemptId: result.attemptId,
    label: formatDate(result.createdAt),
    date: result.createdAt,
    percentage: result.percentage,
    accuracy: result.accuracy,
    testTitle: titles.get(result.testId) ?? 'Test',
  }));
  return { scoreTrend: points, accuracyTrend: points };
}

export class AnalyticsService {
  constructor(
    private readonly tests: TestRepository,
    private readonly attempts: AttemptRepository,
  ) {}

  async dashboard(userId: string): Promise<DashboardData> {
    const [tests, history, results, resumeAttempts] = await Promise.all([
      this.tests.list(userId),
      this.attempts.listHistory(userId),
      this.attempts.listResults(userId),
      this.attempts.listInProgress(userId),
    ]);
    const titles = new Map(tests.map((test) => [test.id, test.title]));
    const { scoreTrend } = buildTrends(results, titles);
    const weakTopics = aggregateWeakTopics(results).slice(0, 5);
    const percentages = results.map((result) => result.percentage);
    const accuracies = results.map((result) => result.accuracy);

    return {
      testCount: tests.length,
      attemptCount: history.length,
      completedCount: results.length,
      averagePercentage: average(percentages),
      highestPercentage: percentages.length > 0 ? Math.max(...percentages) : 0,
      averageAccuracy: average(accuracies),
      scoreTrend,
      recentAttempts: history.filter((item) => item.status === 'submitted').slice(0, 5),
      resumeAttempts,
      weakTopics,
    };
  }

  async analytics(userId: string, filter: AnalyticsFilter = {}): Promise<AnalyticsData> {
    const [tests, allResults] = await Promise.all([
      this.tests.list(userId, { includeArchived: true }),
      this.attempts.listResults(userId),
    ]);
    const results = filterResults(allResults, filter);
    const titles = new Map(tests.map((test) => [test.id, test.title]));
    const subjects = new Map(tests.map((test) => [test.id, test.subject]));
    const { scoreTrend, accuracyTrend } = buildTrends(results, titles);
    const percentages = results.map((result) => result.percentage);
    const accuracies = results.map((result) => result.accuracy);

    const subjectMap = new Map<string, { attempts: number; percentages: number[]; accuracies: number[] }>();
    for (const result of results) {
      const subject = subjects.get(result.testId) ?? 'Uncategorised';
      const current = subjectMap.get(subject) ?? { attempts: 0, percentages: [], accuracies: [] };
      current.attempts += 1;
      current.percentages.push(result.percentage);
      current.accuracies.push(result.accuracy);
      subjectMap.set(subject, current);
    }

    return {
      attemptCount: results.length,
      averagePercentage: average(percentages),
      highestPercentage: percentages.length > 0 ? Math.max(...percentages) : 0,
      lowestPercentage: percentages.length > 0 ? Math.min(...percentages) : 0,
      averageAccuracy: average(accuracies),
      totalTimeSeconds: results.reduce((sum, result) => sum + result.timeTakenSeconds, 0),
      scoreTrend,
      accuracyTrend,
      subjectPerformance: [...subjectMap.entries()]
        .map(([subject, value]) => ({
          subject,
          attempts: value.attempts,
          averagePercentage: average(value.percentages),
          accuracy: average(value.accuracies),
        }))
        .sort((a, b) => b.averagePercentage - a.averagePercentage),
      weakTopics: aggregateWeakTopics(results).slice(0, 8),
      tests,
    };
  }

  async subjects(): Promise<string[]> {
    return this.tests.listSubjects();
  }

  async testsForUser(userId: string): Promise<TestSummary[]> {
    return this.tests.list(userId, { includeArchived: true });
  }
}
