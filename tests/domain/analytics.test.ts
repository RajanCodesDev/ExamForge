import { describe, expect, it } from 'vitest';
import {
  aggregateSubjects,
  aggregateTimePerTest,
  aggregateTopics,
  answerAccuracy,
  averageAttemptAccuracy,
  averageAttemptPercentage,
  buildProgress,
  buildScoreDistribution,
  sumOutcomes,
  weightedPercentage,
  type AttemptMetricDetails,
} from '@/domain/analytics';
import type { TopicStat } from '@/domain/scoring';

function attempt(overrides: Partial<AttemptMetricDetails> = {}): AttemptMetricDetails {
  const totalScore = overrides.totalScore ?? 8;
  const maxScore = overrides.maxScore ?? 10;
  return {
    attemptId: 'attempt-1',
    testId: 'test-1',
    testTitle: 'Test One',
    subject: 'Mathematics',
    testVersion: 1,
    totalScore,
    maxScore,
    percentage: maxScore > 0 ? (totalScore / maxScore) * 100 : 0,
    correctCount: 2,
    incorrectCount: 0,
    unansweredCount: 0,
    accuracy: 100,
    timeTakenSeconds: 60,
    topicStats: [],
    createdAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

function topic(overrides: Partial<TopicStat> & Pick<TopicStat, 'topic'>): TopicStat {
  return {
    total: 1,
    correct: 1,
    incorrect: 0,
    unanswered: 0,
    score: 1,
    maxScore: 1,
    ...overrides,
  };
}

describe('analytics metric semantics', () => {
  it('returns zeroes and an insufficient comparison for an empty history', () => {
    expect(averageAttemptPercentage([])).toBe(0);
    expect(weightedPercentage([])).toBe(0);
    expect(answerAccuracy([])).toBe(0);
    expect(averageAttemptAccuracy([])).toBe(0);
    expect(sumOutcomes([])).toEqual({ correct: 0, incorrect: 0, unanswered: 0 });
    expect(aggregateTopics([])).toEqual([]);
    expect(aggregateSubjects([])).toEqual([]);
    expect(aggregateTimePerTest([])).toEqual([]);
    expect(buildScoreDistribution([]).map((bucket) => bucket.count)).toEqual([0, 0, 0, 0]);
    expect(buildProgress([])).toEqual({
      firstPercentage: null,
      previousPercentage: null,
      latestPercentage: null,
      latestDelta: null,
      overallDelta: null,
      direction: 'insufficient',
    });
  });

  it('keeps average attempt percentage, weighted percentage, and answer accuracy distinct', () => {
    const attempts = [
      attempt({
        attemptId: 'small',
        totalScore: 8,
        maxScore: 10,
        percentage: 80,
        correctCount: 2,
        incorrectCount: 0,
        accuracy: 100,
        timeTakenSeconds: 60,
      }),
      attempt({
        attemptId: 'large',
        totalScore: 4,
        maxScore: 20,
        percentage: 20,
        correctCount: 1,
        incorrectCount: 3,
        accuracy: 25,
        timeTakenSeconds: 120,
      }),
    ];

    expect(averageAttemptPercentage(attempts)).toBe(50);
    expect(weightedPercentage(attempts)).toBe(40);
    expect(averageAttemptAccuracy(attempts)).toBe(62.5);
    expect(answerAccuracy(attempts)).toBe(50);
    expect(sumOutcomes(attempts)).toEqual({ correct: 3, incorrect: 3, unanswered: 0 });
  });

  it('preserves negative marks and rounds aggregate values to two decimals', () => {
    const attempts = [
      attempt({ attemptId: 'positive', totalScore: 2, maxScore: 3, percentage: 66.666 }),
      attempt({ attemptId: 'negative', totalScore: -2, maxScore: 10, percentage: -20 }),
    ];

    expect(averageAttemptPercentage(attempts)).toBe(23.33);
    expect(weightedPercentage(attempts)).toBe(0);
    expect(buildScoreDistribution(attempts).map((bucket) => bucket.count)).toEqual([1, 0, 1, 0]);
  });

  it('pools topic counts and excludes unanswered questions from topic accuracy', () => {
    const attempts = [
      attempt({
        attemptId: 'first',
        topicStats: [
          topic({ topic: 'alpha', total: 2, correct: 1, incorrect: 1, score: 1, maxScore: 2 }),
          topic({ topic: 'beta', total: 1, correct: 0, incorrect: 0, unanswered: 1, score: 0, maxScore: 1 }),
        ],
      }),
      attempt({
        attemptId: 'second',
        topicStats: [
          topic({ topic: 'alpha', total: 1, correct: 1, incorrect: 0, score: 1, maxScore: 1 }),
          topic({ topic: 'beta', total: 1, correct: 1, incorrect: 0, score: 1, maxScore: 1 }),
          topic({
            topic: 'gamma',
            total: 2,
            correct: 0,
            incorrect: 0,
            unanswered: 2,
            score: 0,
            maxScore: 2,
          }),
        ],
      }),
    ];

    const topics = aggregateTopics(attempts);
    expect(topics.find((entry) => entry.topic === 'alpha')).toMatchObject({
      total: 3,
      correct: 2,
      incorrect: 1,
      unanswered: 0,
      score: 2,
      maxScore: 3,
      accuracy: 66.67,
    });
    expect(topics.find((entry) => entry.topic === 'beta')).toMatchObject({
      total: 2,
      correct: 1,
      incorrect: 0,
      unanswered: 1,
      accuracy: 100,
    });
    // Lower accuracy first, then more observations, then alphabetical. Topics with no
    // attempted answers have no accuracy and are excluded from the weak-topic ranking.
    expect(topics.map((entry) => entry.topic)).toEqual(['alpha', 'beta']);
  });

  it('groups subjects with pooled weighted scores and pooled accuracy', () => {
    const attempts = [
      attempt({
        attemptId: 'math-1',
        testId: 'test-a',
        subject: 'Mathematics',
        totalScore: 5,
        maxScore: 10,
        percentage: 50,
        correctCount: 1,
        incorrectCount: 1,
        accuracy: 50,
      }),
      attempt({
        attemptId: 'math-2',
        testId: 'test-b',
        subject: 'Mathematics',
        totalScore: 20,
        maxScore: 20,
        percentage: 100,
        correctCount: 2,
        incorrectCount: 0,
        accuracy: 100,
      }),
      attempt({
        attemptId: 'physics',
        testId: 'test-c',
        subject: 'Physics',
        totalScore: 0,
        maxScore: 4,
        percentage: 0,
        correctCount: 0,
        incorrectCount: 0,
        unansweredCount: 1,
        accuracy: 0,
      }),
    ];

    const subjects = aggregateSubjects(attempts);
    expect(subjects[0]).toMatchObject({
      subject: 'Mathematics',
      attempts: 2,
      averagePercentage: 75,
      weightedPercentage: 83.33,
      accuracy: 75,
      correct: 3,
      incorrect: 1,
    });
    expect(subjects[1]).toMatchObject({
      subject: 'Physics',
      attempts: 1,
      averagePercentage: 0,
      weightedPercentage: 0,
      accuracy: 0,
      unanswered: 1,
    });
  });

  it('aggregates average time per test using the latest version title', () => {
    const attempts = [
      attempt({
        attemptId: 'one',
        testId: 'test-a',
        testTitle: 'Old title',
        timeTakenSeconds: 60,
        createdAt: '2026-01-01T10:00:00.000Z',
      }),
      attempt({
        attemptId: 'two',
        testId: 'test-a',
        testTitle: 'New title',
        timeTakenSeconds: 120,
        createdAt: '2026-01-02T10:00:00.000Z',
      }),
      attempt({
        attemptId: 'three',
        testId: 'test-b',
        testTitle: 'Other test',
        timeTakenSeconds: 30,
        createdAt: '2026-01-03T10:00:00.000Z',
      }),
    ];

    expect(aggregateTimePerTest(attempts)).toEqual([
      {
        testId: 'test-a',
        testTitle: 'New title',
        attempts: 2,
        totalTimeSeconds: 180,
        averageTimeSeconds: 90,
      },
      {
        testId: 'test-b',
        testTitle: 'Other test',
        attempts: 1,
        totalTimeSeconds: 30,
        averageTimeSeconds: 30,
      },
    ]);
  });

  it('uses inclusive lower and exclusive upper score-band boundaries', () => {
    const attempts = [-5, 0, 39.99, 40, 59.99, 60, 79.99, 80, 100].map((percentage, index) =>
      attempt({ attemptId: `attempt-${index}`, percentage }),
    );

    expect(buildScoreDistribution(attempts).map((bucket) => bucket.label)).toEqual([
      'Below 40%',
      '40–59%',
      '60–79%',
      '80–100%',
    ]);
    expect(buildScoreDistribution(attempts).map((bucket) => bucket.count)).toEqual([3, 2, 2, 2]);
  });

  it('compares the latest attempt with the previous one and with the first attempt', () => {
    expect(buildProgress([attempt({ percentage: 50 })])).toMatchObject({
      firstPercentage: 50,
      previousPercentage: null,
      latestPercentage: 50,
      latestDelta: null,
      overallDelta: null,
      direction: 'insufficient',
    });

    expect(buildProgress([attempt({ percentage: 50 }), attempt({ percentage: 100 })])).toMatchObject({
      latestDelta: 50,
      overallDelta: 50,
      direction: 'improved',
    });

    expect(buildProgress([attempt({ percentage: 80 }), attempt({ percentage: 60 })])).toMatchObject({
      latestDelta: -20,
      overallDelta: -20,
      direction: 'declined',
    });

    expect(buildProgress([attempt({ percentage: 70 }), attempt({ percentage: 70 })])).toMatchObject({
      latestDelta: 0,
      direction: 'steady',
    });

    expect(
      buildProgress([
        attempt({ percentage: 50 }),
        attempt({ percentage: 100 }),
        attempt({ percentage: 90 }),
      ]),
    ).toMatchObject({
      latestDelta: -10,
      overallDelta: 40,
      direction: 'declined',
    });
  });
});
