import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DAILY_QUIZ_DEFAULT_DURATION_SECONDS,
  dailyQuizSourceId,
  dailyQuizToTestDefinition,
  isValidCalendarDate,
  localDateString,
  validateDailyQuizPayload,
  type DailyQuizPayload,
  type DailyQuizQuestion,
} from '@/domain/dailyQuiz';

function loadSample(): unknown {
  const file = path.resolve(process.cwd(), 'public/samples/sample-daily-quiz.json');
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

function validPayload(): DailyQuizPayload {
  const parsed = validateDailyQuizPayload(loadSample());
  if (!parsed.ok) {
    throw new Error(`sample daily quiz is invalid: ${parsed.errors[0]?.message ?? 'unknown'}`);
  }
  return structuredClone(parsed.value);
}

function question(prefix: string, index: number): DailyQuizQuestion {
  return {
    prompt: `${prefix} question number ${index}?`,
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    correctOptionIndex: index % 4,
    explanation: `Explanation ${index}`,
    topic: prefix,
    difficulty: 'medium',
  };
}

function sectionQuestions(prefix: string): DailyQuizQuestion[] {
  return Array.from({ length: 15 }, (_, index) => {
    const difficulty = index < 2 ? 'easy' : index < 8 ? 'medium' : 'hard';
    return { ...question(prefix, index), difficulty };
  });
}

function fullPayload(): DailyQuizPayload {
  const payload = validPayload();
  payload.durationSeconds = 2_160;
  payload.generalAgriculture = sectionQuestions('General Agriculture');
  payload.quantitativeAptitude = sectionQuestions('Quantitative Aptitude');
  return payload;
}

describe('daily quiz payload validation', () => {
  it('accepts the shipped 15 GK + 15 English sample', () => {
    const result = validateDailyQuizPayload(loadSample());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schemaVersion).toBe('1.0');
    expect(result.value.gk).toHaveLength(15);
    expect(result.value.english).toHaveLength(15);
    expect(result.value.gk?.every((item) => item.options.length === 4)).toBe(true);
  });

  it('accepts any normalized paper name and rejects invalid papers', () => {
    const payload = validPayload();
    const wrongVersion = validateDailyQuizPayload({ ...payload, schemaVersion: '2.0' });
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.errors[0]?.path).toBe('schemaVersion');
    }

    for (const date of ['22-12-2026', '2026-02-30', '2026-13-01', '2026-00-10']) {
      const badDate = validateDailyQuizPayload({ ...payload, date });
      expect(badDate.ok, `date ${date} should be rejected`).toBe(false);
    }

    const netEnglish = validateDailyQuizPayload({
      ...payload,
      paper: '  NET   English  ',
    });
    expect(netEnglish.ok).toBe(true);
    if (netEnglish.ok) {
      expect(netEnglish.value.paper).toBe('NET English');
    }

    for (const paper of ['', 'A', 'x'.repeat(81), 'Bad\nPaper']) {
      const result = validateDailyQuizPayload({ ...payload, paper });
      expect(result.ok, `paper ${JSON.stringify(paper)} should be rejected`).toBe(false);
      if (!result.ok) {
        expect(result.errors[0]?.path).toBe('paper');
      }
    }
  });

  it('accepts variable question counts and optional sections, and rejects empty or oversized papers', () => {
    const payload = validPayload();
    const variable = validateDailyQuizPayload({
      ...payload,
      gk: payload.gk!.slice(0, 5),
      english: payload.english!.slice(0, 7),
      generalAgriculture: sectionQuestions('General Agriculture').slice(0, 3),
    });
    expect(variable.ok).toBe(true);
    if (variable.ok) {
      expect(variable.value.gk).toHaveLength(5);
      expect(variable.value.english).toHaveLength(7);
      expect(variable.value.generalAgriculture).toHaveLength(3);
      expect(variable.value.quantitativeAptitude).toBeUndefined();
    }

    const englishOnly = validateDailyQuizPayload({
      schemaVersion: payload.schemaVersion,
      date: payload.date,
      paper: 'NET',
      durationSeconds: 600,
      english: payload.english!.slice(0, 4),
    });
    expect(englishOnly.ok).toBe(true);
    if (englishOnly.ok) {
      expect(englishOnly.value.english).toHaveLength(4);
      expect(englishOnly.value.gk).toBeUndefined();
    }

    const noSections = validateDailyQuizPayload({
      schemaVersion: payload.schemaVersion,
      date: payload.date,
      paper: payload.paper,
    });
    expect(noSections.ok).toBe(false);
    if (!noSections.ok) {
      expect(noSections.errors[0]?.path).toBe('(root)');
      expect(noSections.errors[0]?.message).toMatch(/at least one/i);
    }

    const emptyGk = validateDailyQuizPayload({ ...payload, gk: [] });
    expect(emptyGk.ok).toBe(false);
    if (!emptyGk.ok) {
      expect(emptyGk.errors[0]?.path).toBe('gk');
    }

    const oversizedSection = validateDailyQuizPayload({
      ...payload,
      gk: Array.from({ length: 101 }, (_, index) => question('gk-overflow', index)),
    });
    expect(oversizedSection.ok).toBe(false);
    if (!oversizedSection.ok) {
      expect(oversizedSection.errors[0]?.path).toBe('gk');
      expect(oversizedSection.errors[0]?.message).toMatch(/at most 100/);
    }

    const oversizedTotal = validateDailyQuizPayload({
      ...payload,
      gk: Array.from({ length: 100 }, (_, index) => question('gk-total', index)),
      english: Array.from({ length: 100 }, (_, index) => question('eng-total', index)),
      generalAgriculture: [question('ga-total', 0)],
    });
    expect(oversizedTotal.ok).toBe(false);
    if (!oversizedTotal.ok) {
      expect(oversizedTotal.errors.some((error) => error.path === '(root)')).toBe(true);
    }

    const extraKey = validateDailyQuizPayload({ ...payload, unexpected: true });
    expect(extraKey.ok).toBe(false);
    if (!extraKey.ok) {
      expect(extraKey.errors[0]?.path).toBe('(root)');
    }

    const badQuestionKey = validateDailyQuizPayload({
      ...payload,
      gk: [{ ...payload.gk![0]!, answer: 'B' }, ...payload.gk!.slice(1)],
    });
    expect(badQuestionKey.ok).toBe(false);
  });

  it('rejects duplicate prompts across sections and duplicate options within a question', () => {
    const payload = validPayload();
    payload.gk![0] = { ...payload.gk![0]!, prompt: '  Which   planet is known as the Red Planet? ' };
    payload.english![0] = {
      ...payload.english![0]!,
      prompt: 'which planet is known as the red planet?',
    };
    const duplicatePrompt = validateDailyQuizPayload(payload);
    expect(duplicatePrompt.ok).toBe(false);
    if (!duplicatePrompt.ok) {
      expect(duplicatePrompt.errors.some((error) => error.message.includes('Duplicate'))).toBe(
        true,
      );
    }

    const duplicateOptions = validPayload();
    duplicateOptions.english![0] = {
      ...duplicateOptions.english![0]!,
      options: ['Alpha', 'alpha', 'Gamma', 'Delta'],
    };
    const optionsResult = validateDailyQuizPayload(duplicateOptions);
    expect(optionsResult.ok).toBe(false);
    if (!optionsResult.ok) {
      expect(optionsResult.errors.some((error) => error.message.includes('unique'))).toBe(true);
    }
  });

  it('validates option counts, correctOptionIndex, duration bounds, and title length', () => {
    const base = validPayload();
    const threeOptions = structuredClone(base);
    threeOptions.gk![0] = {
      ...threeOptions.gk![0]!,
      options: ['One', 'Two', 'Three'],
    };
    expect(validateDailyQuizPayload(threeOptions).ok).toBe(false);

    for (const index of [-1, 4, 1.5]) {
      const badIndex = structuredClone(base);
      badIndex.gk![0] = { ...badIndex.gk![0]!, correctOptionIndex: index };
      expect(validateDailyQuizPayload(badIndex).ok, `index ${index}`).toBe(false);
    }

    expect(validateDailyQuizPayload({ ...base, durationSeconds: 299 }).ok).toBe(false);
    expect(validateDailyQuizPayload({ ...base, durationSeconds: 7_201 }).ok).toBe(false);
    expect(validateDailyQuizPayload({ ...base, durationSeconds: 600 }).ok).toBe(true);
    expect(validateDailyQuizPayload({ ...base, title: 'x' }).ok).toBe(false);
  });

  it('checks real calendar dates and builds local date strings', () => {
    expect(isValidCalendarDate('2026-12-22')).toBe(true);
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-02-29')).toBe(false);
    expect(isValidCalendarDate('2026-2-9')).toBe(false);
    expect(localDateString(new Date(2026, 11, 22, 23, 59))).toBe('2026-12-22');
    expect(localDateString(new Date(2026, 0, 2, 0, 1))).toBe('2026-01-02');
  });

  it('accepts the 60-question format with General Agriculture and Quantitative Aptitude', () => {
    const payload = fullPayload();
    const result = validateDailyQuizPayload(payload);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.durationSeconds).toBe(2_160);
    expect(result.value.generalAgriculture).toHaveLength(15);
    expect(result.value.quantitativeAptitude).toHaveLength(15);
    expect(result.value.generalAgriculture?.[0]?.difficulty).toBe('easy');

    const variableSection = structuredClone(payload);
    variableSection.quantitativeAptitude = variableSection.quantitativeAptitude?.slice(0, 14);
    const variableResult = validateDailyQuizPayload(variableSection);
    expect(variableResult.ok).toBe(true);
    if (variableResult.ok) {
      expect(variableResult.value.quantitativeAptitude).toHaveLength(14);
    }

    const duplicate = structuredClone(payload);
    duplicate.generalAgriculture![0] = {
      ...duplicate.generalAgriculture![0]!,
      prompt: duplicate.gk![0]!.prompt,
    };
    const duplicateResult = validateDailyQuizPayload(duplicate);
    expect(duplicateResult.ok).toBe(false);
    if (!duplicateResult.ok) {
      expect(
        duplicateResult.errors.some(
          (error) =>
            error.message.includes('Duplicate') &&
            error.path.includes('generalAgriculture'),
        ),
      ).toBe(true);
    }

    expect(validateDailyQuizPayload({ ...payload, durationSeconds: 299 }).ok).toBe(false);
    expect(validateDailyQuizPayload({ ...payload, durationSeconds: 7_201 }).ok).toBe(false);
  });

  it('accepts custom subjects in the structured sections format and rejects conflicts', () => {
    const base = {
      schemaVersion: '1.0' as const,
      date: '2026-12-29',
      paper: 'NET',
      durationSeconds: 900,
    };
    const structured = {
      ...base,
      sections: [
        {
          title: '  English   Literature ',
          questions: [question('Literature', 0), question('Literature', 1)],
        },
        { title: 'Language Aptitude', questions: [question('Language', 0)] },
      ],
    };
    const result = validateDailyQuizPayload(structured);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.sections?.[0]?.title).toBe('English Literature');
    expect(result.value.sections?.map((section) => section.questions.length)).toEqual([2, 1]);

    const duplicateTitle = validateDailyQuizPayload({
      ...base,
      sections: [
        { title: 'English', questions: [question('First', 0)] },
        { title: '  english ', questions: [question('Second', 0)] },
      ],
    });
    expect(duplicateTitle.ok).toBe(false);
    if (!duplicateTitle.ok) {
      expect(duplicateTitle.errors[0]?.path).toContain('sections');
    }

    const duplicatePrompt = validateDailyQuizPayload({
      ...base,
      sections: [
        { title: 'Section A', questions: [question('Shared', 0)] },
        { title: 'Section B', questions: [question('Shared', 0)] },
      ],
    });
    expect(duplicatePrompt.ok).toBe(false);
    if (!duplicatePrompt.ok) {
      expect(duplicatePrompt.errors.some((error) => error.message.includes('Duplicate'))).toBe(
        true,
      );
    }

    const mixed = validateDailyQuizPayload({
      ...structured,
      english: [question('Legacy', 0)],
    });
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) {
      expect(mixed.errors[0]?.message).toMatch(/not both/i);
    }

    expect(validateDailyQuizPayload({ ...base, sections: [] }).ok).toBe(false);
    expect(validateDailyQuizPayload(base).ok).toBe(false);
  });
});

describe('daily quiz to test definition conversion', () => {
  it('creates 15 GK and 15 English single-choice questions worth +1 with a -0.25 penalty', () => {
    const payload = validPayload();
    const definition = dailyQuizToTestDefinition(payload);

    expect(definition.id).toBe(dailyQuizSourceId('2026-12-22', 'ASRB Prelims'));
    expect(definition.id).toBe('daily-quiz-2026-12-22-asrb-prelims');
    expect(definition.version).toBe(1);
    expect(definition.category).toBe('Daily Quiz');
    expect(definition.subject).toBe('Daily Quiz');
    expect(definition.totalMarks).toBe(30);
    expect(definition.negativeMarking).toEqual({ enabled: true, marks: 0.25 });
    expect(definition.durationSeconds).toBe(1_800);
    expect(definition.sections.map((section) => section.title)).toEqual([
      'General Knowledge',
      'English',
    ]);
    expect(definition.sections.map((section) => section.questions.length)).toEqual([15, 15]);

    const questions = definition.sections.flatMap((section) => section.questions);
    expect(questions).toHaveLength(30);
    expect(questions.every((item) => item.type === 'single_choice')).toBe(true);
    expect(questions.every((item) => item.marks === 1)).toBe(true);
    expect(questions.every((item) => item.negativeMarks === 0.25)).toBe(true);
    const choiceQuestions = questions.filter((item) => item.type === 'single_choice');
    expect(choiceQuestions.every((item) => item.options.length === 4)).toBe(true);

    const first = questions[0];
    const source = payload.gk![0]!;
    expect(first?.type).toBe('single_choice');
    if (first?.type === 'single_choice') {
      expect(first.correctOptionId).toBe(['a', 'b', 'c', 'd'][source.correctOptionIndex]);
      expect(first.tags).toEqual([source.topic]);
      expect(first.explanation).toBe(source.explanation);
    }
  });

  it('uses the Mains slug, defaults title and duration, and applies explicit version numbers', () => {
    const payload = validPayload();
    delete payload.title;
    delete payload.durationSeconds;
    payload.paper = 'ASRB Mains';
    payload.gk![0] = { ...payload.gk![0]!, difficulty: undefined, topic: undefined };
    const definition = dailyQuizToTestDefinition(payload, { version: 3 });

    expect(definition.id).toBe('daily-quiz-2026-12-22-asrb-mains');
    expect(definition.version).toBe(3);
    expect(definition.title).toBe('ASRB Mains Daily Quiz - 2026-12-22');
    expect(definition.durationSeconds).toBe(DAILY_QUIZ_DEFAULT_DURATION_SECONDS);
    const first = definition.sections[0]?.questions[0];
    expect(first?.difficulty).toBe('medium');
    expect(first?.tags).toEqual(['General Knowledge']);
  });

  it('converts all four sections for a 60-question paper', () => {
    const payload = fullPayload();
    const definition = dailyQuizToTestDefinition(payload);
    expect(definition.totalMarks).toBe(60);
    expect(definition.durationSeconds).toBe(2_160);
    expect(definition.sections.map((section) => section.title)).toEqual([
      'General Knowledge',
      'English',
      'General Agriculture',
      'Quantitative Aptitude',
    ]);
    expect(definition.sections.map((section) => section.questions.length)).toEqual([
      15, 15, 15, 15,
    ]);
    const questions = definition.sections.flatMap((section) => section.questions);
    expect(questions).toHaveLength(60);
    expect(new Set(questions.map((item) => item.id)).size).toBe(60);
    expect(questions.every((item) => item.type === 'single_choice')).toBe(true);
    expect(questions.every((item) => item.marks === 1)).toBe(true);
    expect(questions.every((item) => item.negativeMarks === 0.25)).toBe(true);
    expect(questions.some((item) => item.difficulty === 'easy')).toBe(true);
  });

  it('converts a structured multi-subject paper with custom titles', () => {
    const payload = validateDailyQuizPayload({
      schemaVersion: '1.0',
      date: '2026-12-29',
      paper: 'NET',
      durationSeconds: 900,
      sections: [
        {
          title: 'English Literature',
          questions: [question('Literature', 0), question('Literature', 1)],
        },
        { title: 'Language Aptitude', questions: [question('Language', 0)] },
      ],
    });
    expect(payload.ok).toBe(true);
    if (!payload.ok) return;

    const definition = dailyQuizToTestDefinition(payload.value);
    expect(definition.id).toBe('daily-quiz-2026-12-29-net');
    expect(definition.totalMarks).toBe(3);
    expect(definition.durationSeconds).toBe(900);
    expect(definition.sections.map((section) => section.id)).toEqual([
      'english-literature',
      'language-aptitude',
    ]);
    expect(definition.sections.map((section) => section.title)).toEqual([
      'English Literature',
      'Language Aptitude',
    ]);
    const questions = definition.sections.flatMap((section) => section.questions);
    expect(questions.map((item) => item.id)).toEqual(['s1-01', 's1-02', 's2-01']);
    expect(new Set(questions.map((item) => item.id)).size).toBe(3);
    expect(questions.every((item) => item.marks === 1 && item.negativeMarks === 0.25)).toBe(true);
  });

  it('derives a stable slug and source ID for any new paper name', () => {
    const payload = validPayload();
    delete payload.title;
    payload.paper = 'SSC CGL';
    const definition = dailyQuizToTestDefinition(payload);
    expect(dailyQuizSourceId('2026-12-22', 'SSC CGL')).toBe(
      'daily-quiz-2026-12-22-ssc-cgl',
    );
    expect(definition.id).toBe('daily-quiz-2026-12-22-ssc-cgl');
    expect(definition.title).toBe('SSC CGL Daily Quiz - 2026-12-22');
    expect(dailyQuizSourceId('2026-12-22', '  ASRB   Prelims ')).toBe(
      'daily-quiz-2026-12-22-asrb-prelims',
    );
  });
});
