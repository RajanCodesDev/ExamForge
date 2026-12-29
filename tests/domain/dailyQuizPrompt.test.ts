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
    subjects: [
      { title: 'General Knowledge', count: 15 },
      { title: 'English', count: 15 },
    ],
    ...overrides,
  };
}

describe('daily quiz AI prompt builder', () => {
  it('builds a structured starter prompt and JSON schema for the selected subjects', () => {
    const prompt = buildDailyQuizPrompt(promptInput());

    expect(prompt).toContain('EXAM PAPER: ASRB Prelims');
    expect(prompt).toContain('QUIZ DATE: 2026-12-29');
    expect(prompt).toContain('DURATION: 1800 seconds (30 minutes)');
    expect(prompt).toContain('TOTAL QUESTIONS: 30');
    expect(prompt).toContain('"paper": "ASRB Prelims"');
    expect(prompt).toContain('"sections": [');
    expect(prompt).toContain('"title": "General Knowledge"');
    expect(prompt).toContain('"questions": [ exactly 15 question objects ]');
    expect(prompt).toContain('"title": "English"');
    expect(prompt).toContain(
      'Return exactly these subjects in this order with these exact "title" values: "General Knowledge", "English".',
    );
    expect(prompt).toContain('- "General Knowledge": exactly 15 questions.');
    expect(prompt).toContain('- "English": exactly 15 questions.');
    expect(prompt).not.toContain('generalAgriculture');
    expect(prompt).toContain('"correctOptionIndex": 0 | 1 | 2 | 3');
    expect(prompt).toContain('{{PREVIOUS_QUESTIONS}}');
  });

  it('changes the JSON schema when subjects are added or removed', () => {
    const prompt = buildDailyQuizPrompt(
      promptInput({
        paper: 'NET',
        date: '2026-12-30',
        durationSeconds: 600,
        subjects: [
          { title: 'English Literature', count: 5 },
          { title: 'Language Aptitude', count: 4 },
          { title: 'Comprehension', count: 3 },
        ],
      }),
    );

    expect(prompt).toContain('EXAM PAPER: NET');
    expect(prompt).toContain('DURATION: 600 seconds (10 minutes)');
    expect(prompt).toContain('TOTAL QUESTIONS: 12');
    expect(prompt).toContain('"paper": "NET"');
    expect(prompt).toContain('"title": "English Literature"');
    expect(prompt).toContain('"title": "Language Aptitude"');
    expect(prompt).toContain('"title": "Comprehension"');
    expect(prompt).toContain('"questions": [ exactly 5 question objects ]');
    expect(prompt).toContain('"questions": [ exactly 4 question objects ]');
    expect(prompt).toContain('"questions": [ exactly 3 question objects ]');
    expect(prompt).toContain(
      'exact "title" values: "English Literature", "Language Aptitude", "Comprehension".',
    );
    expect(prompt).not.toContain('General Knowledge');
    expect(prompt).not.toContain('"title": "English",');
  });

  it('validates subjects, duplicate titles, counts, duration, date, and paper name', () => {
    expect(validateDailyQuizPromptInput(promptInput())).toEqual([]);

    expect(validateDailyQuizPromptInput(promptInput({ subjects: [] })).join(' ')).toMatch(
      /at least one subject/i,
    );

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          subjects: [
            { title: 'English', count: 5 },
            { title: '  english  ', count: 5 },
          ],
        }),
      ).join(' '),
    ).toMatch(/duplicate subject/i);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          subjects: [{ title: 'A', count: 5 }],
        }),
      ).join(' '),
    ).toMatch(/subject 1/i);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          subjects: [{ title: 'English', count: 101 }],
        }),
      ).join(' '),
    ).toMatch(/between 1 and 100/i);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          subjects: [
            { title: 'Section A', count: 100 },
            { title: 'Section B', count: 100 },
            { title: 'Section C', count: 1 },
          ],
        }),
      ).join(' '),
    ).toMatch(/cannot exceed 200/i);

    expect(
      validateDailyQuizPromptInput(
        promptInput({
          subjects: Array.from({ length: 21 }, (_, index) => ({
            title: `Subject ${index + 1}`,
            count: 1,
          })),
        }),
      ).join(' '),
    ).toMatch(/at most 20 subjects/i);

    expect(validateDailyQuizPromptInput(promptInput({ durationSeconds: 299 })).length).toBeGreaterThan(0);
    expect(validateDailyQuizPromptInput(promptInput({ durationSeconds: 7_201 })).length).toBeGreaterThan(0);
    expect(validateDailyQuizPromptInput(promptInput({ date: '2026-02-30' })).length).toBeGreaterThan(0);
    expect(validateDailyQuizPromptInput(promptInput({ paper: 'A' })).length).toBeGreaterThan(0);

    expect(() => buildDailyQuizPrompt(promptInput({ durationSeconds: 10 }))).toThrow();
  });
});
