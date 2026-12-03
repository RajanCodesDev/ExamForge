import { roundMarks } from '@/domain/questions/shared';
import type { TopicStat } from '@/domain/scoring';

/**
 * Aggregation inputs intentionally accept the persisted result shape rather than a
 * dashboard-specific DTO. Every function here is pure so the metric definitions can be
 * exercised without SQLite and reused by both the dashboard and the analytics screen.
 *
 * Metric semantics:
 * - attempt percentage = marks earned / maximum marks for that attempt;
 * - average attempt percentage = unweighted mean of attempt percentages;
 * - weighted percentage = pooled marks earned / pooled maximum marks;
 * - answer accuracy = correct answers / (correct + incorrect), excluding unanswered.
 */
export interface AttemptMetricInput {
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracy: number;
  timeTakenSeconds: number;
  topicStats: readonly TopicStat[];
}

export interface AttemptMetricDetails extends AttemptMetricInput {
  attemptId: string;
  testId: string;
  testTitle: string;
  subject: string;
  testVersion: number;
  createdAt: string;
}

export interface OutcomeTotals {
  correct: number;
  incorrect: number;
  unanswered: number;
}

export interface WeakTopic {
  topic: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  score: number;
  maxScore: number;
  accuracy: number;
}

export interface SubjectPerformance {
  subject: string;
  attempts: number;
  averagePercentage: number;
  weightedPercentage: number;
  accuracy: number;
  correct: number;
  incorrect: number;
  unanswered: number;
}

export interface TimePerTest {
  testId: string;
  testTitle: string;
  attempts: number;
  totalTimeSeconds: number;
  averageTimeSeconds: number;
}

export type ProgressDirection = 'improved' | 'declined' | 'steady' | 'insufficient';

export interface ProgressSummary {
  firstPercentage: number | null;
  previousPercentage: number | null;
  latestPercentage: number | null;
  latestDelta: number | null;
  overallDelta: number | null;
  direction: ProgressDirection;
}

export interface ScoreBucket {
  label: string;
  min: number;
  max: number;
  count: number;
}

export function roundMetric(value: number): number {
  const rounded = roundMarks(value);
  return rounded === 0 ? 0 : rounded;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return roundMetric(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function averageAttemptPercentage(
  attempts: readonly AttemptMetricInput[],
): number {
  return mean(attempts.map((attempt) => attempt.percentage));
}

/** Each attempt contributes its own earned and maximum marks, so a 20-mark attempt
 * carries twice the weight of a 10-mark attempt. */
export function weightedPercentage(attempts: readonly AttemptMetricInput[]): number {
  const earned = attempts.reduce((sum, attempt) => sum + attempt.totalScore, 0);
  const possible = attempts.reduce((sum, attempt) => sum + attempt.maxScore, 0);
  return possible > 0 ? roundMetric((earned / possible) * 100) : 0;
}

/** Unweighted mean of the stored per-attempt accuracy values. */
export function averageAttemptAccuracy(
  attempts: readonly AttemptMetricInput[],
): number {
  return mean(attempts.map((attempt) => attempt.accuracy));
}

/** Pooled correct answers divided by pooled attempted answers. Unanswered questions
 * never lower this metric; they are reported separately. */
export function answerAccuracy(attempts: readonly AttemptMetricInput[]): number {
  const totals = sumOutcomes(attempts);
  const attempted = totals.correct + totals.incorrect;
  return attempted > 0 ? roundMetric((totals.correct / attempted) * 100) : 0;
}

export function sumOutcomes(attempts: readonly AttemptMetricInput[]): OutcomeTotals {
  return attempts.reduce<OutcomeTotals>(
    (totals, attempt) => ({
      correct: totals.correct + attempt.correctCount,
      incorrect: totals.incorrect + attempt.incorrectCount,
      unanswered: totals.unanswered + attempt.unansweredCount,
    }),
    { correct: 0, incorrect: 0, unanswered: 0 },
  );
}

export function aggregateTopics(attempts: readonly AttemptMetricInput[]): WeakTopic[] {
  const topics = new Map<string, Omit<WeakTopic, 'accuracy'>>();
  for (const attempt of attempts) {
    for (const topic of attempt.topicStats) {
      const current = topics.get(topic.topic) ?? {
        topic: topic.topic,
        total: 0,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
        score: 0,
        maxScore: 0,
      };
      current.total += topic.total;
      current.correct += topic.correct;
      current.incorrect += topic.incorrect;
      current.unanswered += topic.unanswered;
      current.score += topic.score;
      current.maxScore += topic.maxScore;
      topics.set(topic.topic, current);
    }
  }

  return [...topics.values()]
    // A topic with no attempted answers has no accuracy to report. Treating it as 0%
    // would rank unattempted material as the weakest area and hide topics that were
    // actually answered incorrectly.
    .filter((topic) => topic.correct + topic.incorrect > 0)
    .map((topic) => {
      const attempted = topic.correct + topic.incorrect;
      return {
        ...topic,
        score: roundMetric(topic.score),
        maxScore: roundMetric(topic.maxScore),
        accuracy: attempted > 0 ? roundMetric((topic.correct / attempted) * 100) : 0,
      };
    })
    .sort(
      (a, b) =>
        a.accuracy - b.accuracy ||
        b.total - a.total ||
        a.topic.localeCompare(b.topic),
    );
}

/** Subject is read from the attempt version snapshot, not the current test row, so a
 * later rename or archive cannot relabel historical results. */
export function aggregateSubjects(
  attempts: readonly AttemptMetricDetails[],
): SubjectPerformance[] {
  const subjects = new Map<
    string,
    {
      attempts: number;
      percentages: number[];
      totalScore: number;
      maxScore: number;
      correct: number;
      incorrect: number;
      unanswered: number;
    }
  >();

  for (const attempt of attempts) {
    const current = subjects.get(attempt.subject) ?? {
      attempts: 0,
      percentages: [],
      totalScore: 0,
      maxScore: 0,
      correct: 0,
      incorrect: 0,
      unanswered: 0,
    };
    current.attempts += 1;
    current.percentages.push(attempt.percentage);
    current.totalScore += attempt.totalScore;
    current.maxScore += attempt.maxScore;
    current.correct += attempt.correctCount;
    current.incorrect += attempt.incorrectCount;
    current.unanswered += attempt.unansweredCount;
    subjects.set(attempt.subject, current);
  }

  return [...subjects.entries()]
    .map(([subject, value]) => {
      const attempted = value.correct + value.incorrect;
      return {
        subject,
        attempts: value.attempts,
        averagePercentage: mean(value.percentages),
        weightedPercentage:
          value.maxScore > 0 ? roundMetric((value.totalScore / value.maxScore) * 100) : 0,
        accuracy: attempted > 0 ? roundMetric((value.correct / attempted) * 100) : 0,
        correct: value.correct,
        incorrect: value.incorrect,
        unanswered: value.unanswered,
      };
    })
    .sort(
      (a, b) =>
        b.averagePercentage - a.averagePercentage ||
        a.subject.localeCompare(b.subject),
    );
}

export function aggregateTimePerTest(
  attempts: readonly AttemptMetricDetails[],
): TimePerTest[] {
  const tests = new Map<
    string,
    { testTitle: string; attempts: number; totalTimeSeconds: number; latestCreatedAt: string }
  >();

  for (const attempt of attempts) {
    const current = tests.get(attempt.testId) ?? {
      testTitle: attempt.testTitle,
      attempts: 0,
      totalTimeSeconds: 0,
      latestCreatedAt: '',
    };
    current.attempts += 1;
    current.totalTimeSeconds += attempt.timeTakenSeconds;
    if (attempt.createdAt >= current.latestCreatedAt) {
      current.latestCreatedAt = attempt.createdAt;
      current.testTitle = attempt.testTitle;
    }
    tests.set(attempt.testId, current);
  }

  return [...tests.entries()]
    .map(([testId, value]) => ({
      testId,
      testTitle: value.testTitle,
      attempts: value.attempts,
      totalTimeSeconds: value.totalTimeSeconds,
      averageTimeSeconds: Math.round(value.totalTimeSeconds / value.attempts),
    }))
    .sort(
      (a, b) =>
        b.totalTimeSeconds - a.totalTimeSeconds || a.testTitle.localeCompare(b.testTitle),
    );
}

export function buildScoreDistribution(
  attempts: readonly AttemptMetricInput[],
): ScoreBucket[] {
  const buckets: ScoreBucket[] = [
    { label: 'Below 40%', min: -Infinity, max: 40, count: 0 },
    { label: '40–59%', min: 40, max: 60, count: 0 },
    { label: '60–79%', min: 60, max: 80, count: 0 },
    { label: '80–100%', min: 80, max: Infinity, count: 0 },
  ];

  for (const attempt of attempts) {
    const bucket = buckets.find(
      (candidate) =>
        attempt.percentage >= candidate.min && attempt.percentage < candidate.max,
    );
    if (bucket) bucket.count += 1;
  }

  return buckets;
}

/** Expects attempts in chronological order. The delta is against the immediately
 * preceding filtered attempt; overall delta is against the first filtered attempt. */
export function buildProgress(attempts: readonly AttemptMetricInput[]): ProgressSummary {
  if (attempts.length === 0) {
    return {
      firstPercentage: null,
      previousPercentage: null,
      latestPercentage: null,
      latestDelta: null,
      overallDelta: null,
      direction: 'insufficient',
    };
  }

  const first = attempts[0];
  const latest = attempts[attempts.length - 1];
  const previous = attempts.length > 1 ? attempts[attempts.length - 2] : undefined;
  const latestDelta =
    latest && previous ? roundMetric(latest.percentage - previous.percentage) : null;
  const overallDelta =
    latest && first && attempts.length > 1
      ? roundMetric(latest.percentage - first.percentage)
      : null;

  return {
    firstPercentage: first?.percentage ?? null,
    previousPercentage: previous?.percentage ?? null,
    latestPercentage: latest?.percentage ?? null,
    latestDelta,
    overallDelta,
    direction:
      latestDelta === null
        ? 'insufficient'
        : latestDelta > 0
          ? 'improved'
          : latestDelta < 0
            ? 'declined'
            : 'steady',
  };
}
