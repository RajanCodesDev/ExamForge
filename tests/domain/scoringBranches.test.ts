import { describe, expect, it } from 'vitest';
import { resolveScoring, scoreQuestion } from '@/domain/questions';
import { scoreAssertionReason } from '@/domain/questions/assertionReason';
import { scoreMatch } from '@/domain/questions/matchFollowing';
import { scoreMultipleChoice } from '@/domain/questions/multipleChoice';
import { scoreOrdering } from '@/domain/questions/ordering';
import { scoreSingleChoice } from '@/domain/questions/singleChoice';
import { scoreTrueFalse } from '@/domain/questions/trueFalse';
import { aggregateAttemptResult, isPassed } from '@/domain/scoring';
import type {
  AssertionReasonQuestion,
  MatchQuestion,
  MultipleChoiceQuestion,
  OrderingQuestion,
  SingleChoiceQuestion,
  TrueFalseQuestion,
} from '@/domain/test/schema';
import { testDefinitionSchema } from '@/domain/test/schema';
import { buildQuestionSnapshots } from '@/domain/test/snapshots';

function options(...ids: string[]): { id: string; text: string }[] {
  return ids.map((id) => ({ id, text: id.toUpperCase() }));
}

function items(...ids: string[]): { id: string; text: string }[] {
  return ids.map((id) => ({ id, text: id.toUpperCase() }));
}

const allOrNothing = { mode: 'all_or_nothing' } as const;

const single: SingleChoiceQuestion = {
  id: 'single',
  type: 'single_choice',
  prompt: 'Pick A',
  marks: 4,
  negativeMarks: 1,
  tags: [],
  options: options('a', 'b'),
  correctOptionId: 'a',
};

const multiple: MultipleChoiceQuestion = {
  id: 'multiple',
  type: 'multiple_choice',
  prompt: 'Pick A and B',
  marks: 4,
  negativeMarks: 1,
  tags: [],
  options: options('a', 'b', 'c'),
  correctOptionIds: ['a', 'b'],
};

const trueFalse: TrueFalseQuestion = {
  id: 'true-false',
  type: 'true_false',
  prompt: 'True or false',
  marks: 4,
  negativeMarks: 1,
  tags: [],
  correctAnswer: true,
};

const assertionReason: AssertionReasonQuestion = {
  id: 'assertion',
  type: 'assertion_reason',
  prompt: 'Choose the best option',
  assertion: 'Assertion',
  reason: 'Reason',
  marks: 4,
  negativeMarks: 1,
  tags: [],
  options: options('a', 'b'),
  correctOptionId: 'a',
};

const match: MatchQuestion = {
  id: 'match',
  type: 'match_the_following',
  prompt: 'Match the pairs',
  marks: 4,
  negativeMarks: 1,
  tags: [],
  leftItems: items('l1', 'l2'),
  rightItems: items('r1', 'r2'),
  correctPairs: [
    { leftId: 'l1', rightId: 'r1' },
    { leftId: 'l2', rightId: 'r2' },
  ],
};

const ordering: OrderingQuestion = {
  id: 'ordering',
  type: 'ordering',
  prompt: 'Put these in order',
  marks: 4,
  negativeMarks: 1,
  tags: [],
  items: items('a', 'b', 'c', 'd'),
  correctOrder: ['a', 'b', 'c', 'd'],
};

describe('all-or-nothing question scoring', () => {
  it('scores single-choice correct, incorrect, unanswered, and invalid responses', () => {
    expect(scoreSingleChoice(single, { optionId: 'a' }, 1)).toEqual({
      status: 'correct',
      marksAwarded: 4,
      isPartial: false,
    });
    expect(scoreSingleChoice(single, { optionId: 'b' }, 1)).toEqual({
      status: 'incorrect',
      marksAwarded: -1,
      isPartial: false,
    });
    expect(scoreSingleChoice(single, null, 1)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
    expect(scoreSingleChoice(single, { optionId: 'missing' }, 1)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
  });

  it('scores true/false correct, incorrect, and unanswered responses', () => {
    expect(scoreTrueFalse(trueFalse, { value: true }, 1)).toEqual({
      status: 'correct',
      marksAwarded: 4,
      isPartial: false,
    });
    expect(scoreTrueFalse(trueFalse, { value: false }, 1)).toEqual({
      status: 'incorrect',
      marksAwarded: -1,
      isPartial: false,
    });
    expect(scoreTrueFalse(trueFalse, null, 1)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
    expect(scoreTrueFalse(trueFalse, { value: 'true' }, 1)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
  });

  it('scores assertion-reason correct, incorrect, and unanswered responses', () => {
    expect(scoreAssertionReason(assertionReason, { optionId: 'a' }, 1)).toEqual({
      status: 'correct',
      marksAwarded: 4,
      isPartial: false,
    });
    expect(scoreAssertionReason(assertionReason, { optionId: 'b' }, 1)).toEqual({
      status: 'incorrect',
      marksAwarded: -1,
      isPartial: false,
    });
    expect(scoreAssertionReason(assertionReason, null, 1)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
  });

  it('scores multiple-choice exactly, negatively, and treats malformed input as unanswered', () => {
    expect(scoreMultipleChoice(multiple, { optionIds: ['a', 'b'] }, 1, allOrNothing)).toEqual({
      status: 'correct',
      marksAwarded: 4,
      isPartial: false,
    });
    expect(scoreMultipleChoice(multiple, { optionIds: ['a'] }, 1, allOrNothing)).toEqual({
      status: 'incorrect',
      marksAwarded: -1,
      isPartial: false,
    });
    expect(scoreMultipleChoice(multiple, { optionIds: [] }, 1, allOrNothing)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
    expect(scoreMultipleChoice(multiple, { optionIds: ['a', 'missing'] }, 1, allOrNothing)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
  });

  it('scores matching and ordering with negative marks when not exact', () => {
    expect(
      scoreMatch(
        match,
        {
          pairs: { l1: 'r1', l2: 'r2' },
        },
        1,
        allOrNothing,
      ),
    ).toEqual({ status: 'correct', marksAwarded: 4, isPartial: false });

    expect(scoreMatch(match, { pairs: { l1: 'r1' } }, 1, allOrNothing)).toEqual({
      status: 'incorrect',
      marksAwarded: -1,
      isPartial: false,
    });

    expect(
      scoreMatch(match, { pairs: { l1: 'r2', l2: 'r1' } }, 1, allOrNothing),
    ).toEqual({ status: 'incorrect', marksAwarded: -1, isPartial: false });

    expect(scoreOrdering(ordering, { order: ['a', 'b', 'c', 'd'] }, 1, allOrNothing)).toEqual({
      status: 'correct',
      marksAwarded: 4,
      isPartial: false,
    });
    expect(scoreOrdering(ordering, { order: ['a', 'b', 'd', 'c'] }, 1, allOrNothing)).toEqual({
      status: 'incorrect',
      marksAwarded: -1,
      isPartial: false,
    });
    expect(scoreOrdering(ordering, { order: [] }, 1, allOrNothing)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
    expect(scoreOrdering(ordering, { order: ['a', 'a', 'b', 'c'] }, 1, allOrNothing)).toEqual({
      status: 'unanswered',
      marksAwarded: 0,
      isPartial: false,
    });
  });
});

describe('partial-credit question scoring', () => {
  const noPenalty = { mode: 'partial', wrongOptionPenalty: 0 } as const;
  const halfPenalty = { mode: 'partial', wrongOptionPenalty: 0.5 } as const;

  it('awards partial marks to a correct subset of multiple-choice options', () => {
    expect(scoreMultipleChoice(multiple, { optionIds: ['a'] }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 2,
      isPartial: true,
    });
    expect(scoreMultipleChoice(multiple, { optionIds: ['c'] }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 0,
      isPartial: false,
    });
  });

  it('applies the configured wrong-option penalty without exceeding the question marks', () => {
    expect(scoreMultipleChoice(multiple, { optionIds: ['a', 'c'] }, 1, halfPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 1,
      isPartial: true,
    });
    expect(
      scoreMultipleChoice(multiple, { optionIds: ['a', 'b', 'c'] }, 1, halfPenalty),
    ).toEqual({ status: 'incorrect', marksAwarded: 3, isPartial: true });
  });

  it('awards partial marks per correct matching pair and per correct ordering position', () => {
    expect(scoreMatch(match, { pairs: { l1: 'r1' } }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 2,
      isPartial: true,
    });
    expect(scoreMatch(match, { pairs: { l1: 'r1', l2: 'r1' } }, 1, halfPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 1,
      isPartial: true,
    });
    expect(scoreMatch(match, { pairs: { l1: 'r2', l2: 'r1' } }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 0,
      isPartial: false,
    });

    expect(scoreOrdering(ordering, { order: ['a', 'b', 'd', 'c'] }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 2,
      isPartial: true,
    });
    expect(scoreOrdering(ordering, { order: ['a', 'b', 'd', 'c'] }, 1, halfPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 1,
      isPartial: true,
    });
    expect(scoreOrdering(ordering, { order: ['a', 'b'] }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 2,
      isPartial: true,
    });
    expect(scoreOrdering(ordering, { order: ['d', 'c', 'b', 'a'] }, 1, noPenalty)).toEqual({
      status: 'incorrect',
      marksAwarded: 0,
      isPartial: false,
    });
  });

  it('still awards full marks for an exact partial-mode answer', () => {
    expect(scoreMultipleChoice(multiple, { optionIds: ['a', 'b'] }, 1, halfPenalty)).toEqual({
      status: 'correct',
      marksAwarded: 4,
      isPartial: false,
    });
    expect(
      scoreMatch(match, { pairs: { l1: 'r1', l2: 'r2' } }, 1, halfPenalty),
    ).toEqual({ status: 'correct', marksAwarded: 4, isPartial: false });
    expect(
      scoreOrdering(ordering, { order: ['a', 'b', 'c', 'd'] }, 1, halfPenalty),
    ).toEqual({ status: 'correct', marksAwarded: 4, isPartial: false });
  });
});

describe('scoring rule resolution and dispatch', () => {
  const testScoring = { mode: 'partial', wrongOptionPenalty: 0.5 } as const;

  it('forces all-or-nothing on single-answer types and lets question rules override the test', () => {
    expect(resolveScoring(single, testScoring)).toEqual({ mode: 'all_or_nothing' });
    expect(resolveScoring(trueFalse, testScoring)).toEqual({ mode: 'all_or_nothing' });
    expect(resolveScoring(assertionReason, testScoring)).toEqual({ mode: 'all_or_nothing' });
    expect(resolveScoring(multiple, testScoring)).toEqual({
      mode: 'partial',
      wrongOptionPenalty: 0.5,
    });
    expect(
      resolveScoring(
        { ...multiple, scoring: { mode: 'all_or_nothing' } },
        testScoring,
      ),
    ).toEqual({ mode: 'all_or_nothing' });
    expect(resolveScoring(match, { mode: 'all_or_nothing', wrongOptionPenalty: 0 })).toEqual({
      mode: 'all_or_nothing',
    });
    expect(resolveScoring(ordering, testScoring)).toEqual({
      mode: 'partial',
      wrongOptionPenalty: 0.5,
    });
  });

  it('dispatches every question type to its scorer', () => {
    expect(scoreQuestion(single, { optionId: 'a' }, 1, allOrNothing).status).toBe('correct');
    expect(scoreQuestion(multiple, { optionIds: ['a', 'b'] }, 1, allOrNothing).status).toBe(
      'correct',
    );
    expect(scoreQuestion(trueFalse, { value: true }, 1, allOrNothing).status).toBe('correct');
    expect(scoreQuestion(assertionReason, { optionId: 'a' }, 1, allOrNothing).status).toBe(
      'correct',
    );
    expect(
      scoreQuestion(
        match,
        { pairs: { l1: 'r1', l2: 'r2' } },
        1,
        allOrNothing,
      ).status,
    ).toBe('correct');
    expect(
      scoreQuestion(ordering, { order: ['a', 'b', 'c', 'd'] }, 1, allOrNothing).status,
    ).toBe('correct');
  });
});

describe('snapshot resolution', () => {
  it('applies test-level negative marking and lets a question override it', () => {
    const definition = testDefinitionSchema.parse({
      schemaVersion: '1.0',
      id: 'snapshot-resolution',
      version: 1,
      title: 'Snapshot resolution',
      category: 'Practice',
      subject: 'Mixed',
      difficulty: 'easy',
      durationSeconds: 600,
      passingMarks: 0,
      negativeMarking: { enabled: true, marks: 1.5 },
      sections: [
        {
          id: 's1',
          title: 'Section',
          questions: [
            { ...single, id: 'default-negative', negativeMarks: undefined },
            { ...single, id: 'overridden-negative', negativeMarks: 0 },
          ],
        },
      ],
    });

    const snapshots = buildQuestionSnapshots(definition);
    expect(snapshots.map((snapshot) => snapshot.resolvedNegativeMarks)).toEqual([1.5, 0]);
    expect(snapshots.every((snapshot) => snapshot.resolvedScoring.mode === 'all_or_nothing')).toBe(
      true,
    );
  });
});

describe('aggregate attempt result', () => {
  it('combines all six outcomes into totals, accuracy, section, and topic statistics', () => {
    const definition = testDefinitionSchema.parse({
      schemaVersion: '1.0',
      id: 'aggregate-scoring',
      version: 1,
      title: 'Aggregate scoring',
      category: 'Practice',
      subject: 'Mixed',
      difficulty: 'medium',
      durationSeconds: 600,
      passingMarks: 5,
      negativeMarking: { enabled: true, marks: 1 },
      scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
      sections: [
        {
          id: 's1',
          title: 'Section one',
          questions: [
            {
              id: 'q1',
              type: 'single_choice',
              prompt: 'Pick A',
              marks: 4,
              tags: ['alpha', 'alpha'],
              options: options('a', 'b'),
              correctOptionId: 'a',
            },
            {
              id: 'q2',
              type: 'multiple_choice',
              prompt: 'Pick A and B',
              marks: 4,
              tags: ['alpha'],
              options: options('a', 'b'),
              correctOptionIds: ['a', 'b'],
            },
          ],
        },
        {
          id: 's2',
          title: 'Section two',
          questions: [
            {
              id: 'q3',
              type: 'true_false',
              prompt: 'True or false',
              marks: 2,
              correctAnswer: true,
            },
            {
              id: 'q4',
              type: 'ordering',
              prompt: 'Order these',
              marks: 4,
              tags: ['geometry'],
              items: items('a', 'b', 'c'),
              correctOrder: ['a', 'b', 'c'],
            },
          ],
        },
      ],
    });

    const snapshots = buildQuestionSnapshots(definition, () => 0);
    const result = aggregateAttemptResult(
      snapshots,
      {
        q1: { optionId: 'a' },
        q2: { optionIds: ['a'] },
        q4: { order: ['b', 'a', 'c'] },
      },
      90.9,
    );

    expect(result.totalScore).toBe(2);
    expect(result.maxScore).toBe(14);
    expect(result.percentage).toBe(14.29);
    expect(result.correctCount).toBe(1);
    expect(result.incorrectCount).toBe(2);
    expect(result.unansweredCount).toBe(1);
    expect(result.accuracy).toBe(33.33);
    expect(result.timeTakenSeconds).toBe(90);
    expect(result.questionResults.map((item) => item.marksAwarded)).toEqual([4, -1, 0, -1]);
    expect(result.questionResults[2]?.selectedAnswer).toBeNull();

    const sectionOne = result.sectionStats.find((section) => section.sectionId === 's1');
    expect(sectionOne).toEqual({
      sectionId: 's1',
      title: 'Section one',
      total: 2,
      correct: 1,
      incorrect: 1,
      unanswered: 0,
      score: 3,
      maxScore: 8,
    });
    const sectionTwo = result.sectionStats.find((section) => section.sectionId === 's2');
    expect(sectionTwo).toEqual({
      sectionId: 's2',
      title: 'Section two',
      total: 2,
      correct: 0,
      incorrect: 1,
      unanswered: 1,
      score: -1,
      maxScore: 6,
    });

    const alpha = result.topicStats.find((topic) => topic.topic === 'alpha');
    expect(alpha).toEqual({
      topic: 'alpha',
      total: 2,
      correct: 1,
      incorrect: 1,
      unanswered: 0,
      score: 3,
      maxScore: 8,
    });
    expect(result.topicStats.find((topic) => topic.topic === 'General')).toMatchObject({
      total: 1,
      unanswered: 1,
      score: 0,
      maxScore: 2,
    });
    expect(result.topicStats.find((topic) => topic.topic === 'geometry')).toMatchObject({
      total: 1,
      incorrect: 1,
      score: -1,
      maxScore: 4,
    });
  });

  it('preserves a negative total score and percentage', () => {
    const definition = testDefinitionSchema.parse({
      schemaVersion: '1.0',
      id: 'negative-total',
      version: 1,
      title: 'Negative total',
      category: 'Practice',
      subject: 'Mixed',
      difficulty: 'easy',
      durationSeconds: 60,
      passingMarks: 0,
      negativeMarking: { enabled: true, marks: 2 },
      sections: [
        {
          id: 's1',
          title: 'Section',
          questions: [
            {
              id: 'q1',
              type: 'single_choice',
              prompt: 'Pick A',
              marks: 4,
              options: options('a', 'b'),
              correctOptionId: 'a',
            },
          ],
        },
      ],
    });

    const result = aggregateAttemptResult(
      buildQuestionSnapshots(definition),
      { q1: { optionId: 'b' } },
      1.9,
    );
    expect(result.totalScore).toBe(-2);
    expect(result.percentage).toBe(-50);
    expect(result.accuracy).toBe(0);
    expect(result.timeTakenSeconds).toBe(1);
  });

  it('returns zeroed aggregates for an empty snapshot set', () => {
    const result = aggregateAttemptResult([], {}, 0);
    expect(result).toMatchObject({
      totalScore: 0,
      maxScore: 0,
      percentage: 0,
      accuracy: 0,
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: 0,
      timeTakenSeconds: 0,
      sectionStats: [],
      topicStats: [],
    });
  });

  it('uses passing marks when present and a 40% fallback otherwise', () => {
    expect(isPassed(39.99, 39.99, 0)).toBe(false);
    expect(isPassed(40, 40, 0)).toBe(true);
    expect(isPassed(100, 9.99, 10)).toBe(false);
    expect(isPassed(0, 10, 10)).toBe(true);
  });
});
