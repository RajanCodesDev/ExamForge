import type { OrderingQuestion, ScoringRule } from '@/domain/test/schema';
import {
  hasAnyAnswer,
  isRecord,
  negativeAward,
  partialAward,
  type OrderingResponse,
  type ScoreOutcome,
} from './shared';

export function isOrderingResponse(
  question: OrderingQuestion,
  response: unknown,
): response is OrderingResponse {
  if (!isRecord(response) || !Array.isArray(response.order)) return false;
  if (!response.order.every((id): id is string => typeof id === 'string')) return false;
  const validIds = new Set(question.items.map((item) => item.id));
  return new Set(response.order).size === response.order.length && response.order.every((id) => validIds.has(id));
}

export function scoreOrdering(
  question: OrderingQuestion,
  response: unknown,
  negativeMarks: number,
  scoring: ScoringRule,
): ScoreOutcome {
  if (!hasAnyAnswer(response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (!isOrderingResponse(question, response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }

  const order = response.order;
  const expected = question.correctOrder;
  const isExact = order.length === expected.length && order.every((id, index) => id === expected[index]);

  if (isExact) {
    return { status: 'correct', marksAwarded: question.marks, isPartial: false };
  }

  if (scoring.mode === 'partial') {
    let correct = 0;
    let wrong = 0;
    order.forEach((id, index) => {
      if (expected[index] === id) correct += 1;
      else wrong += 1;
    });
    const marks = partialAward(
      correct,
      wrong,
      expected.length,
      question.marks,
      scoring.wrongOptionPenalty,
    );
    return { status: 'incorrect', marksAwarded: marks, isPartial: marks > 0 };
  }

  return {
    status: 'incorrect',
    marksAwarded: negativeAward(negativeMarks),
    isPartial: false,
  };
}
