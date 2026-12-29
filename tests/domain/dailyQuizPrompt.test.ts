import { describe, expect, it } from 'vitest';
import {
  buildDailyQuizPrompt,
  validateDailyQuizPromptInput,
  type DailyQuizPromptInput,
} from '@/domain/dailyQuiz';

function promptInput(overrides: Partial<DailyQuizPromptInput> = {}): DailyQuizPromptInput {
  return {
    paper: 'ASRB Prelims',
    date: '2026-12-29',
    durationSeconds: 1_800,
    counts: {
      gk: 15,
      english: 15,
      generalAgriculture: 0,
      quantitativeAptitude: 0,
    },
    ...overrides,
  };
}

describe('daily quiz AI prompt builder', () => {
  it('builds a starter prompt and JSON schema for the selected sections only', () => {
    const prompt = buildDailyQuizPrompt(promptInput());

    expect(prompt).toContain('EXAM PAPER: ASRB Prelims');
    expect(prompt).toContain('QUIZ DATE: 2026-12-29');
    expect(prompt).toContain('DURATION: 1800 seconds (30 minutes)');
    expect(prompt).toContain('TOTAL QUESTIONS: 30');
    expect(prompt).toContain('"paper": "ASRB Prelims"');
    expect(prompt).toContain('"gk": [ exactly 15 question objects ]');
    expect(prompt).toContain('"english": [ exactly 15 question objects ]');
    expect(prompt).toContain('Include ONLY these section keys: "gk", "english"');
    expect(prompt).toContain('- General Knowledge ("gk"): exactly 15 questions.');
    expect(prompt).toContain('- English ("english"): exactly 15 questions.');
    expect(prompt).not.toContain('generalAgriculture');
    expect(prompt).not.toContain('quantitativeAptitude');
    expect(prompt).toContain('"correctOptionIndex": 0 | 1 | 2 | 3');
    expect(prompt).toContain('{{PREVIOUS_QUESTIONS}}');
  });

  it('supports a variable-length English-only prompt for another exam type', () => {
    const prompt = buildDailyQuizPrompt(
      promptInput({
        paper: 'NET',
        date: '2026-12-30',
        durationSeconds: 600,
        counts: {
          gk: 0,
          english: 5,
          generalAgriculture: 0,
          quantitativeAptitude: 0,
        },
      }),
    );

    expect(prompt).toContain('EXAM PAPER: NET');
    expect(prompt).toContain('DURATION: 600 seconds (10 minutes)');
    expect(prompt).toContain('TOTAL QUESTIONS: 5');
    expect(prompt).toContain('"paper": "NET"');
    expect(prompt).toContain('"english": [ exactly 5 question objects ]');
    expect(prompt).toContain('Include ONLY these section keys: "english"');
    expect(prompt).not.toContain('"gk": [');
    expect(prompt).not.toContain('General Knowledge ("gk")');
  });

  it('includes every section with flexible counts', () => {
    const prompt = buildDailyQuizPrompt(
      promptInput({
        counts: {
          gk: 2,
          english: 3,
          generalAgriculture: 4,
          quantitativeAptitude: 5,
        },
        durationSeconds: 900,
      }),
    );

    expect(prompt).toContain('TOTAL QUESTIONS: 14');
    expect(prompt).toContain('"gk": [ exactly 2 question objects ]');
    expect(prompt).toContain('"english": [ exactly 3 question objects ]');
    expect(prompt).toContain('"generalAgriculture": [ exactly 4 question objects ]');
    expect(prompt).toContain('"quantitativeAptitude": [ exactly 5 question objects ]');
    expect(prompt).not.toContain('exactly 1 question objects');
  });

  it('validates counts, duration, date, and paper name', () => {
    expect(validateDailyQuizPromptInput(promptInput())).toEqual([]);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          counts: { gk: 0, english: 0, generalAgriculture: 0, quantitativeAptitude: 0 },
        }),
      ).join(' '),
    ).toMatch(/at least one/i);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          counts: { gk: 101, english: 0, generalAgriculture: 0, quantitativeAptitude: 0 },
        }),
      ).join(' '),
    ).toMatch(/between 0 and 100/i);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          counts: { gk: 100, english: 100, generalAgriculture: 1, quantitativeAptitude: 0 },
        }),
      ).join(' '),
    ).toMatch(/cannot exceed 200/i);

    expect(validateDailyQuizPromptInput(promptInput({ durationSeconds: 299 })).length).toBeGreaterThan(0);
    expect(validateDailyQuizPromptInput(promptInput({ durationSeconds: 7_201 })).length).toBeGreaterThan(0);
    expect(validateDailyQuizPromptInput(promptInput({ date: '2026-02-30' })).length).toBeGreaterThan(0);
    expect(validateDailyQuizPromptInput(promptInput({ paper: 'A' })).length).toBeGreaterThan(0);

    expect(() => buildDailyQuizPrompt(promptInput({ durationSeconds: 10 }))).toThrow();
  });
});
