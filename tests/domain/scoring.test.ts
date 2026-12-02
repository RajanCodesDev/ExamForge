import { describe, expect, it } from 'vitest';
import { testDefinitionSchema } from '@/domain/test/schema';
import { buildQuestionSnapshots } from '@/domain/test/snapshots';
import { aggregateAttemptResult } from '@/domain/scoring';
import {
  createDeadlineIso,
  formatClock,
  isExpired,
  remainingMs,
  timeTakenSeconds,
} from '@/domain/timer';
import { scoreMultipleChoice } from '@/domain/questions/multipleChoice';
import { scoreSingleChoice } from '@/domain/questions/singleChoice';
import { readSample } from '../helpers/samples';

function snapshotsFromSample(name: 'general' | 'technical') {
  const parsed = testDefinitionSchema.parse(readSample(name));
  return buildQuestionSnapshots(parsed, () => 0.42);
}

describe('question scoring', () => {
  const question = {
    id: 'q1',
    sectionId: 's1',
    sectionTitle: 'Section',
    position: 0,
    resolvedNegativeMarks: 1,
    resolvedScoring: { mode: 'all_or_nothing' as const },
    type: 'multiple_choice' as const,
    prompt: 'Pick all correct',
    marks: 4,
    tags: [],
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
      { id: 'c', text: 'C' },
    ],
    correctOptionIds: ['a', 'b'],
    negativeMarks: 1,
  };

  it('awards full marks for an exact multiple-choice answer', () => {
    const outcome = scoreMultipleChoice(
      question,
      { optionIds: ['a', 'b'] },
      1,
      { mode: 'all_or_nothing' },
    );
    expect(outcome).toEqual({ status: 'correct', marksAwarded: 4, isPartial: false });
  });

  it('applies negative marks for a wrong all-or-nothing answer', () => {
    const outcome = scoreMultipleChoice(
      question,
      { optionIds: ['a'] },
      1,
      { mode: 'all_or_nothing' },
    );
    expect(outcome).toEqual({ status: 'incorrect', marksAwarded: -1, isPartial: false });
  });

  it('awards proportional partial credit and never below zero', () => {
    const outcome = scoreMultipleChoice(question, { optionIds: ['a', 'c'] }, 1, {
      mode: 'partial',
      wrongOptionPenalty: 0.5,
    });
    expect(outcome.marksAwarded).toBe(1);
    expect(outcome.status).toBe('incorrect');
    expect(outcome.isPartial).toBe(true);

    const floored = scoreMultipleChoice(question, { optionIds: ['c'] }, 1, {
      mode: 'partial',
      wrongOptionPenalty: 0.5,
    });
    expect(floored.marksAwarded).toBe(0);
  });

  it('treats an empty response as unanswered with no deduction', () => {
    const outcome = scoreSingleChoice(
      {
        ...question,
        type: 'single_choice',
        options: question.options,
        correctOptionId: 'a',
      },
      null,
      1,
    );
    expect(outcome).toEqual({ status: 'unanswered', marksAwarded: 0, isPartial: false });
  });
});

describe('aggregate scoring', () => {
  it('scores every shipped question type correctly and builds section and topic statistics', () => {
    const snapshots = snapshotsFromSample('general');
    expect(snapshots).toHaveLength(8);

    const responses = Object.fromEntries(
      snapshots.map((snapshot) => {
        switch (snapshot.type) {
          case 'single_choice':
          case 'assertion_reason':
            return [snapshot.id, { optionId: snapshot.correctOptionId }];
          case 'multiple_choice':
            return [snapshot.id, { optionIds: [...snapshot.correctOptionIds] }];
          case 'true_false':
            return [snapshot.id, { value: snapshot.correctAnswer }];
          case 'match_the_following':
            return [
              snapshot.id,
              {
                pairs: Object.fromEntries(
                  snapshot.correctPairs.map((pair) => [pair.leftId, pair.rightId]),
                ),
              },
            ];
          case 'ordering':
            return [snapshot.id, { order: [...snapshot.correctOrder] }];
        }
      }),
    );

    const result = aggregateAttemptResult(snapshots, responses, 120);
    expect(result.totalScore).toBe(16);
    expect(result.maxScore).toBe(16);
    expect(result.percentage).toBe(100);
    expect(result.accuracy).toBe(100);
    expect(result.correctCount).toBe(8);
    expect(result.incorrectCount).toBe(0);
    expect(result.unansweredCount).toBe(0);
    expect(result.sectionStats).toHaveLength(2);
    expect(result.sectionStats.every((section) => section.score === section.maxScore)).toBe(true);
    expect(result.topicStats.length).toBeGreaterThan(0);
    expect(result.timeTakenSeconds).toBe(120);
  });

  it('reports unanswered questions without awarding or deducting marks', () => {
    const snapshots = snapshotsFromSample('general').slice(0, 2);
    const result = aggregateAttemptResult(snapshots, {}, 0);
    expect(result.unansweredCount).toBe(2);
    expect(result.totalScore).toBe(0);
    expect(result.percentage).toBe(0);
    expect(result.accuracy).toBe(0);
  });
});

describe('persisted deadline timer', () => {
  it('derives remaining time from the stored deadline, not the session', () => {
    const start = Date.parse('2026-01-01T10:00:00.000Z');
    const deadline = createDeadlineIso(start, 600);
    expect(deadline).toBe('2026-01-01T10:10:00.000Z');
    expect(remainingMs(deadline, start + 60_000)).toBe(540_000);
    expect(remainingMs(deadline, start + 700_000)).toBe(0);
    expect(isExpired(deadline, start + 700_000)).toBe(true);
    expect(isExpired(deadline, start + 599_000)).toBe(false);
  });

  it('formats clock values and clamps time taken to the allotted duration', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(65)).toBe('01:05');
    expect(formatClock(3_665)).toBe('01:01:05');
    const start = '2026-01-01T10:00:00.000Z';
    expect(timeTakenSeconds(start, 600, Date.parse('2026-01-01T10:05:00.000Z'))).toBe(300);
    expect(timeTakenSeconds(start, 600, Date.parse('2026-01-01T10:30:00.000Z'))).toBe(600);
  });
});
