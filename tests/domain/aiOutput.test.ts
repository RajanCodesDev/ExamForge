import { describe, expect, it } from 'vitest';
import { AppError } from '@/domain/errors';
import {
  makeGeneratedTestId,
  parseAiGeneratedTest,
} from '@/domain/ai/output';
import type { AiGenerationInput } from '@/domain/ai/types';

const input: AiGenerationInput = {
  mode: 'unit_test',
  subject: 'Science',
  chapter: 'Chemical reactions',
  questionCount: 3,
  difficulty: 'medium',
  durationMinutes: 20,
};

function singleChoice(prompt: string, correctOptionIndex = 1) {
  return {
    type: 'single_choice',
    prompt,
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    correctOptionIndex,
    explanation: 'Because the textbook says so.',
    marks: 5,
  };
}

function trueFalse(prompt: string, correctAnswer = true) {
  return {
    type: 'true_false',
    prompt,
    correctAnswer,
    explanation: 'This follows from the definition.',
    marks: 2,
  };
}

function exam(questions: unknown[], title = 'Chemical Reactions Unit Test') {
  return {
    title,
    description: 'A short unit test.',
    tags: ['chemistry', 'reactions'],
    sections: [
      {
        title: 'Short answers',
        description: 'Answer all questions.',
        questions,
      },
    ],
  };
}

function parse(value: unknown, overrides: Partial<AiGenerationInput> = {}) {
  const text =
    typeof value === 'string' ? value : `\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
  return parseAiGeneratedTest(text, { ...input, ...overrides }, { testId: 'ai-test-1' });
}

describe('AI output validation', () => {
  it('strips fences, assigns safe IDs, and forces application-owned settings', () => {
    const { definition, warnings } = parse(
      exam(
        [
          singleChoice('Which gas is produced when zinc reacts with acid?', 1),
          trueFalse('A catalyst is consumed in a reaction.', false),
          singleChoice('What is the pH of a neutral solution?', 2),
        ],
        'Chemical Reactions Unit Test',
      ),
    );

    expect(warnings).toEqual([]);
    expect(definition.schemaVersion).toBe('1.0');
    expect(definition.id).toBe('ai-test-1');
    expect(definition.version).toBe(1);
    expect(definition.subject).toBe('Science');
    expect(definition.durationSeconds).toBe(20 * 60);
    expect(definition.totalMarks).toBe(3);
    expect(definition.passingMarks).toBe(2);
    expect(definition.negativeMarking).toEqual({ enabled: false, marks: 0 });
    expect(definition.shuffleOptions).toBe(true);
    expect(definition.sections[0]?.id).toBe('sec-1');
    expect(definition.sections[0]?.questions[0]?.id).toBe('q-1');

    const first = definition.sections[0]?.questions[0];
    expect(first?.type).toBe('single_choice');
    if (first?.type === 'single_choice') {
      expect(first.options.map((option) => option.id)).toEqual(['A', 'B', 'C', 'D']);
      expect(first.correctOptionId).toBe('B');
    }
    expect(definition.tags).toContain('ai-generated');
    expect(definition.tags).toContain('unit-test');
  });

  it('ignores model-supplied ids, versions, duration, and scoring', () => {
    const draft = {
      ...exam([singleChoice('Why does a reaction speed up when heated?')]),
      id: 'chosen-by-model',
      version: 99,
      schemaVersion: '9.9',
      durationSeconds: 1,
      totalMarks: 1_000,
      negativeMarking: { enabled: true, marks: 5 },
    };

    const { definition } = parse(draft, { questionCount: 1 });
    expect(definition.id).toBe('ai-test-1');
    expect(definition.version).toBe(1);
    expect(definition.schemaVersion).toBe('1.0');
    expect(definition.durationSeconds).toBe(20 * 60);
    expect(definition.totalMarks).toBe(1);
    expect(definition.negativeMarking.enabled).toBe(false);
  });

  it('removes duplicate prompts and reports them', () => {
    const { definition, warnings } = parse(
      exam([
        singleChoice('What is a reactant?'),
        singleChoice('What is a reactant?'),
        trueFalse('Products form after a reaction.'),
        singleChoice('What is activation energy?'),
      ]),
    );

    expect(definition.sections[0]?.questions).toHaveLength(3);
    expect(warnings.join(' ')).toMatch(/duplicate question/i);
  });

  it('drops malformed questions and warns when fewer than requested survive', () => {
    const { definition, warnings } = parse(
      exam(
        [
          singleChoice('Valid question one?', 0),
          singleChoice('Invalid correct index?', 7),
          trueFalse('Valid statement two?', true),
        ],
        'Mixed quality',
      ),
      { questionCount: 5 },
    );

    expect(definition.sections[0]?.questions).toHaveLength(2);
    expect(warnings.join(' ')).toMatch(/dropped/i);
    expect(warnings.join(' ')).toMatch(/2 usable question\(s\) out of 5/i);
  });

  it('rejects duplicate option text inside one question', () => {
    const draft = exam([
      {
        type: 'single_choice',
        prompt: 'Which option is duplicated?',
        options: ['Same', 'Same', 'Other', 'Another'],
        correctOptionIndex: 0,
      },
    ]);

    expect(() => parse(draft, { questionCount: 1 })).toThrow(
      /did not return any usable questions/i,
    );
  });

  it('surfaces a model refusal without importing anything', () => {
    expect.assertions(2);
    try {
      parse({ error: 'I cannot help with that request.' });
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('ai_refused');
    }
  });

  it('rejects non-JSON provider text', () => {
    expect(() => parse('Sure! Here is your exam.')).toThrow(/not valid JSON/i);
  });

  it('builds a schema-safe id', () => {
    const id = makeGeneratedTestId(
      { ...input, subject: 'Class 10 / Science & Technology' },
      1_700_000_000_000,
    );
    expect(id).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$/);
    expect(id.startsWith('ai-class-10-science-technology-')).toBe(true);
  });
});
