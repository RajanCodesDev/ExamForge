import type { MultipleChoiceQuestion, ScoringRule } from '@/domain/test/schema';
import {
  hasAnyAnswer,
  isRecord,
  negativeAward,
  partialAward,
  sameStringSet,
  uniqueStrings,
  type MultipleChoiceResponse,
  type ScoreOutcome,
} from './shared';

export function isMultipleChoiceResponse(
  question: MultipleChoiceQuestion,
  response: unknown,
): response is MultipleChoiceResponse {
  if (!isRecord(response) || !Array.isArray(response.optionIds)) return false;
  if (!response.optionIds.every((id): id is string => typeof id === 'string')) return false;
  const validIds = new Set(question.options.map((option) => option.id));
  return uniqueStrings(response.optionIds).every((id) => validIds.has(id));
}

export function scoreMultipleChoice(
  question: MultipleChoiceQuestion,
  response: unknown,
  negativeMarks: number,
  scoring: ScoringRule,
): ScoreOutcome {
  if (!hasAnyAnswer(response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (!isMultipleChoiceResponse(question, response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }

  const selected = uniqueStrings(response.optionIds);
  const correct = uniqueStrings(question.correctOptionIds);
  const isExact = sameStringSet(selected, correct);

  if (isExact) {
    return { status: 'correct', marksAwarded: question.marks, isPartial: false };
  }

  if (scoring.mode === 'partial') {
    const correctSelected = selected.filter((id) => correct.includes(id)).length;
    const wrongSelected = selected.filter((id) => !correct.includes(id)).length;
    const marks = partialAward(
      correctSelected,
      wrongSelected,
      correct.length,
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
