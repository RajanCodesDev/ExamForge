import type { TrueFalseQuestion } from '@/domain/test/schema';
import {
  hasAnyAnswer,
  isRecord,
  negativeAward,
  type ScoreOutcome,
  type TrueFalseResponse,
} from './shared';

export function isTrueFalseResponse(
  _question: TrueFalseQuestion,
  response: unknown,
): response is TrueFalseResponse {
  return isRecord(response) && typeof response.value === 'boolean';
}

export function scoreTrueFalse(
  question: TrueFalseQuestion,
  response: unknown,
  negativeMarks: number,
): ScoreOutcome {
  if (!hasAnyAnswer(response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (!isTrueFalseResponse(question, response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (response.value === question.correctAnswer) {
    return { status: 'correct', marksAwarded: question.marks, isPartial: false };
  }
  return {
    status: 'incorrect',
    marksAwarded: negativeAward(negativeMarks),
    isPartial: false,
  };
}
