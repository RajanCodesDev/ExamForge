import { describe, expect, it } from 'vitest';
import { testDefinitionSchema } from '@/domain/test/schema';
import { buildPreview, collectTestWarnings, parseImportText } from '@/domain/test/validation';
import { readSample } from '../helpers/samples';

describe('test definition schema', () => {
  it('accepts both shipped samples', () => {
    for (const name of ['general', 'technical'] as const) {
      const result = testDefinitionSchema.safeParse(readSample(name));
      expect(result.success, `${name} sample should be valid`).toBe(true);
    }
  });

  it('rejects duplicate question ids across sections', () => {
    const input = readSample('general') as Record<string, unknown>;
    const sections = input.sections as { questions: { id: string }[] }[];
    const first = sections[0]?.questions[0];
    const second = sections[1]?.questions[0];
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    if (first && second) second.id = first.id;

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message.includes('Duplicate question ID'))).toBe(
        true,
      );
    }
  });

  it('rejects a correct option that does not exist', () => {
    const input = readSample('general') as {
      sections: { questions: { type: string; correctOptionId?: string }[] }[];
    };
    const question = input.sections[0]?.questions[0];
    expect(question?.type).toBe('single_choice');
    if (question) question.correctOptionId = 'missing-option';

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => issue.message.includes('nonexistent option')),
      ).toBe(true);
    }
  });

  it('rejects declared total marks that disagree with the questions', () => {
    const input = readSample('general') as { totalMarks: number };
    input.totalMarks += 1;

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message.includes('Declared total marks'))).toBe(
        true,
      );
    }
  });

  it('rejects partial scoring on a single-choice question', () => {
    const input = readSample('technical') as {
      scoring: { mode: string; wrongOptionPenalty: number };
    };
    input.scoring = { mode: 'partial', wrongOptionPenalty: 0.25 };

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message.includes('Partial scoring'))).toBe(
        true,
      );
    }
  });

  it('reports JSON syntax errors with a path', () => {
    const result = parseImportText('{ not json');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toMatchObject({ path: '(json)' });
    }
  });

  it('computes a stable preview with warnings for the sample', async () => {
    const parsed = testDefinitionSchema.safeParse(readSample('general'));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const preview = await buildPreview(parsed.data);
    expect(preview.stats.totalQuestions).toBe(8);
    expect(preview.stats.totalMarks).toBe(16);
    expect(preview.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(collectTestWarnings(parsed.data).some((warning) => warning.includes('explanation'))).toBe(
      false,
    );
  });
});
