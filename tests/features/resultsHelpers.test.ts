import { describe, expect, it } from 'vitest';
import type { AttemptAnswer, AttemptHistoryItem } from '@/domain/entities';
import { aggregateAttemptResult } from '@/domain/scoring';
import { testDefinitionSchema } from '@/domain/test/schema';
import { buildQuestionSnapshots } from '@/domain/test/snapshots';
import { findPreviousAttempt } from '@/features/results/comparison';
import {
  buildReviewCounts,
  filterReviewQuestions,
} from '@/features/results/reviewFilters';

function historyItem(
  overrides: Partial<AttemptHistoryItem> &
    Pick<AttemptHistoryItem, 'attemptId' | 'testId' | 'status' | 'submittedAt' | 'percentage'>,
): AttemptHistoryItem {
  return {
    testTitle: 'Test',
    subject: 'Subject',
    testVersion: 1,
    totalScore: 10,
    maxScore: 20,
    accuracy: 50,
    timeTakenSeconds: 60,
    startedAt: '2026-01-01T09:00:00.000Z',
    ...overrides,
  };
}

describe('previous attempt comparison', () => {
  const current = {
    attemptId: 'current',
    testId: 'test-1',
    submittedAt: '2026-01-05T10:00:00.000Z',
  };

  it('selects the latest earlier submitted attempt for the same test', () => {
    const history = [
      historyItem({
        attemptId: 'newer',
        testId: 'test-1',
        status: 'submitted',
        submittedAt: '2026-01-06T10:00:00.000Z',
        percentage: 90,
      }),
      historyItem({
        attemptId: 'previous',
        testId: 'test-1',
        status: 'submitted',
        submittedAt: '2026-01-04T10:00:00.000Z',
        percentage: 70,
      }),
      historyItem({
        attemptId: 'older',
        testId: 'test-1',
        status: 'submitted',
        submittedAt: '2026-01-03T10:00:00.000Z',
        percentage: 60,
      }),
      historyItem({
        attemptId: 'other-test',
        testId: 'test-2',
        status: 'submitted',
        submittedAt: '2026-01-04T12:00:00.000Z',
        percentage: 95,
      }),
      historyItem({
        attemptId: 'in-progress',
        testId: 'test-1',
        status: 'in_progress',
        submittedAt: '2026-01-04T12:00:00.000Z',
        percentage: null,
      }),
      historyItem({
        attemptId: 'current',
        testId: 'test-1',
        status: 'submitted',
        submittedAt: '2026-01-05T10:00:00.000Z',
        percentage: 80,
      }),
    ];

    expect(findPreviousAttempt(history, current)?.attemptId).toBe('previous');
  });

  it('returns null when there is no earlier submitted attempt', () => {
    const history = [
      historyItem({
        attemptId: 'current',
        testId: 'test-1',
        status: 'submitted',
        submittedAt: '2026-01-05T10:00:00.000Z',
        percentage: 80,
      }),
      historyItem({
        attemptId: 'in-progress',
        testId: 'test-1',
        status: 'in_progress',
        submittedAt: null,
        percentage: null,
      }),
    ];

    expect(findPreviousAttempt(history, current)).toBeNull();
  });

  it('ignores malformed submission timestamps', () => {
    const history = [
      historyItem({
        attemptId: 'bad-date',
        testId: 'test-1',
        status: 'submitted',
        submittedAt: 'not-a-date',
        percentage: 70,
      }),
    ];

    expect(findPreviousAttempt(history, current)).toBeNull();
  });
});

describe('review filters', () => {
  const definition = testDefinitionSchema.parse({
    schemaVersion: '1.0',
    id: 'review-filter-test',
    version: 1,
    title: 'Review filter test',
    category: 'Practice',
    subject: 'Mixed',
    difficulty: 'easy',
    durationSeconds: 60,
    passingMarks: 0,
    sections: [
      {
        id: 's1',
        title: 'Section',
        questions: ['q1', 'q2', 'q3', 'q4'].map((id) => ({
          id,
          type: 'single_choice',
          prompt: `Question ${id}`,
          marks: 1,
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionId: 'a',
        })),
      },
    ],
  });

  const snapshots = buildQuestionSnapshots(definition);
  const result = aggregateAttemptResult(
    snapshots,
    {
      q1: { optionId: 'a' },
      q2: { optionId: 'b' },
      q4: { optionId: 'a' },
    },
    10,
  );
  const answers: AttemptAnswer[] = snapshots.map((snapshot, index) => ({
    id: `answer-${index}`,
    attemptId: 'attempt-1',
    questionId: `database-question-${index}`,
    position: index,
    answer: null,
    isMarked: snapshot.id === 'q2' || snapshot.id === 'q3',
    isVisited: true,
    questionSnapshot: snapshot,
    updatedAt: '2026-01-01T09:00:00.000Z',
  }));
  const resultsById = new Map(
    result.questionResults.map((questionResult) => [questionResult.questionId, questionResult]),
  );
  const answersById = new Map(
    answers.map((answer) => [answer.questionSnapshot.id, answer]),
  );

  function filteredIds(filter: Parameters<typeof filterReviewQuestions>[3]): string[] {
    return filterReviewQuestions(snapshots, resultsById, answersById, filter).map(
      (question) => question.id,
    );
  }

  it('counts every status and marked question independently', () => {
    expect(buildReviewCounts(result.questionResults, answers)).toEqual({
      all: 4,
      correct: 2,
      incorrect: 1,
      unanswered: 1,
      marked: 2,
    });
  });

  it('filters by all, correct, incorrect, unanswered, and marked', () => {
    expect(filteredIds('all')).toEqual(['q1', 'q2', 'q3', 'q4']);
    expect(filteredIds('correct')).toEqual(['q1', 'q4']);
    expect(filteredIds('incorrect')).toEqual(['q2']);
    expect(filteredIds('unanswered')).toEqual(['q3']);
    expect(filteredIds('marked')).toEqual(['q2', 'q3']);
  });
});
