import type { SingleChoiceQuestion } from '@/domain/test/schema';
import {
  hasAnyAnswer,
  isRecord,
  negativeAward,
  type ScoreOutcome,
  type SingleChoiceResponse,
} from './shared';

export function isSingleChoiceResponse(
  question: SingleChoiceQuestion,
  response: unknown,
): response is SingleChoiceResponse {
  return (
    isRecord(response) &&
    typeof response.optionId === 'string' &&
    question.options.some((option) => option.id === response.optionId)
  );
}

export function scoreSingleChoice(
  question: SingleChoiceQuestion,
  response: unknown,
  negativeMarks: number,
): ScoreOutcome {
  if (!hasAnyAnswer(response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (!isSingleChoiceResponse(question, response)) {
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
