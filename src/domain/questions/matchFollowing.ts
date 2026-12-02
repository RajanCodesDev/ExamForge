import type { MatchQuestion, ScoringRule } from '@/domain/test/schema';
import {
  hasAnyAnswer,
  isRecord,
  negativeAward,
  partialAward,
  type MatchResponse,
  type ScoreOutcome,
} from './shared';

export function isMatchResponse(question: MatchQuestion, response: unknown): response is MatchResponse {
  if (!isRecord(response) || !isRecord(response.pairs)) return false;
  const leftIds = new Set(question.leftItems.map((item) => item.id));
  const rightIds = new Set(question.rightItems.map((item) => item.id));
  return Object.entries(response.pairs).every(
    ([leftId, rightId]) =>
      leftIds.has(leftId) && typeof rightId === 'string' && rightIds.has(rightId),
  );
}

export function scoreMatch(
  question: MatchQuestion,
  response: unknown,
  negativeMarks: number,
  scoring: ScoringRule,
): ScoreOutcome {
  if (!hasAnyAnswer(response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }
  if (!isMatchResponse(question, response)) {
    return { status: 'unanswered', marksAwarded: 0, isPartial: false };
  }

  const pairs = response.pairs;
  const correctMap = new Map(question.correctPairs.map((pair) => [pair.leftId, pair.rightId]));
  let correct = 0;
  let wrong = 0;

  for (const [leftId, rightId] of Object.entries(pairs)) {
    const expected = correctMap.get(leftId);
    if (expected === undefined) continue;
    if (expected === rightId) correct += 1;
    else wrong += 1;
  }

  const isExact = correct === question.leftItems.length && wrong === 0;

  if (isExact) {
    return { status: 'correct', marksAwarded: question.marks, isPartial: false };
  }

  if (scoring.mode === 'partial') {
    const marks = partialAward(
      correct,
      wrong,
      question.leftItems.length,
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
