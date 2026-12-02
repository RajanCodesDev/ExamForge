import type { AssertionReasonQuestion } from '@/domain/test/schema';
import {
  hasAnyAnswer,
  isRecord,
  negativeAward,
  type AssertionReasonResponse,
  type ScoreOutcome,
} from './shared';

export function isAssertionReasonResponse(
  question: AssertionReasonQuestion,
  response: unknown,
): response is AssertionReasonResponse {
  return (
    isRecord(response) &&
    typeof response.optionId === 'string' &&
    question.options.some((option) => option.id === response.optionId)
  );
}

export function scoreAssertionReason(
  question: AssertionReasonQuestion,
  response: unknown,
  negativeMarks: number,
): ScoreOutcome {
  if (!hasAnyAnswer(response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (!isAssertionReasonResponse(question, response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (response.optionId === question.correctOptionId) {
    return { status: 'correct', marksAwarded: question.marks, isPartial: false };
  }
  return {
    status: 'incorrect',
    marksAwarded: negativeAward(negativeMarks),
    isPartial: false,
  };
}
