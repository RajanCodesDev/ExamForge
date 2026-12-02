import type { Question, ScoringRule } from '@/domain/test/schema';
import { scoreAssertionReason } from './assertionReason';
import { scoreMatch } from './matchFollowing';
import { scoreMultipleChoice } from './multipleChoice';
import { scoreOrdering } from './ordering';
import { scoreSingleChoice } from './singleChoice';
import { scoreTrueFalse } from './trueFalse';
import type { ScoreOutcome } from './shared';

export function resolveScoring(
  question: Question,
  testScoring: { mode: 'all_or_nothing' | 'partial'; wrongOptionPenalty: number },
): ScoringRule {
  if (
    question.type === 'single_choice' ||
    question.type === 'true_false' ||
    question.type === 'assertion_reason'
  ) {
    return { mode: 'all_or_nothing' };
  }
  if (question.scoring) return question.scoring;
  if (testScoring.mode === 'all_or_nothing') return { mode: 'all_or_nothing' };
  return { mode: 'partial', wrongOptionPenalty: testScoring.wrongOptionPenalty };
}

export function scoreQuestion(
  question: Question,
  response: unknown,
  negativeMarks: number,
  scoring: ScoringRule,
): ScoreOutcome {
  switch (question.type) {
    case 'single_choice':
      return scoreSingleChoice(question, response, negativeMarks);
    case 'multiple_choice':
      return scoreMultipleChoice(question, response, negativeMarks, scoring);
    case 'true_false':
      return scoreTrueFalse(question, response, negativeMarks);
    case 'assertion_reason':
      return scoreAssertionReason(question, response, negativeMarks);
    case 'match_the_following':
      return scoreMatch(question, response, negativeMarks, scoring);
    case 'ordering':
      return scoreOrdering(question, response, negativeMarks, scoring);
    default: {
      const exhaustive: never = question;
      throw new Error(`Unsupported question type: ${JSON.stringify(exhaustive)}`);
    }
  }
}
