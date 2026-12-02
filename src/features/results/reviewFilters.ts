import type { AttemptAnswer } from '@/domain/entities';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import type { QuestionResult } from '@/domain/scoring';

export const reviewFilters = ['all', 'correct', 'incorrect', 'unanswered', 'marked'] as const;

export type ReviewFilter = (typeof reviewFilters)[number];

export interface ReviewCounts {
  all: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  marked: number;
}

export function buildReviewCounts(
  questionResults: readonly QuestionResult[],
  answers: readonly AttemptAnswer[],
): ReviewCounts {
  const counts: ReviewCounts = {
    all: questionResults.length,
    correct: 0,
    incorrect: 0,
    unanswered: 0,
    marked: 0,
  };

  for (const result of questionResults) {
    if (result.status === 'correct') counts.correct += 1;
    else if (result.status === 'incorrect') counts.incorrect += 1;
    else counts.unanswered += 1;
  }

  for (const answer of answers) {
    if (answer.isMarked) counts.marked += 1;
  }

  return counts;
}

/**
 * Review filters operate on the immutable attempt snapshot. "marked" reads the
 * candidate's persisted flag, while the other filters read the stored score outcome.
 */
export function filterReviewQuestions(
  questions: readonly QuestionSnapshot[],
  resultsById: ReadonlyMap<string, QuestionResult>,
  answersById: ReadonlyMap<string, AttemptAnswer>,
  filter: ReviewFilter,
): QuestionSnapshot[] {
  if (filter === 'all') return [...questions];
  if (filter === 'marked') {
    return questions.filter((question) => answersById.get(question.id)?.isMarked === true);
  }
  return questions.filter((question) => resultsById.get(question.id)?.status === filter);
}
