import { describe, expect, it } from 'vitest';
import {
  computeTotalMarks,
  testDefinitionSchema,
  type TestDefinition,
} from '@/domain/test/schema';
import { buildPreview, collectTestWarnings, parseImportText } from '@/domain/test/validation';
import { readSample } from '../helpers/samples';

function validSample(name: 'general' | 'technical'): TestDefinition {
  const result = testDefinitionSchema.safeParse(readSample(name));
  if (!result.success) {
    throw new Error(`${name} sample is not valid: ${result.error.issues[0]?.message ?? 'unknown'}`);
  }
  return structuredClone(result.data);
}

function allQuestions(test: TestDefinition) {
  return test.sections.flatMap((section) => section.questions);
}

describe('test definition schema', () => {
  it('accepts both shipped samples and covers all six question types', () => {
    for (const name of ['general', 'technical'] as const) {
      const result = testDefinitionSchema.safeParse(readSample(name));
      expect(result.success, `${name} sample should be valid`).toBe(true);
    }

    const types = new Set(allQuestions(validSample('technical')).map((question) => question.type));
    expect(types).toEqual(
      new Set([
        'single_choice',
        'multiple_choice',
        'true_false',
        'assertion_reason',
        'match_the_following',
        'ordering',
      ]),
    );
  });

  it('rejects unknown top-level fields instead of silently dropping them', () => {
    const input = readSample('general') as Record<string, unknown>;
    input.unexpectedField = true;
    expect(testDefinitionSchema.safeParse(input).success).toBe(false);
  });

  it('rejects duplicate question ids across sections', () => {
    const input = validSample('general');
    const first = input.sections[0]?.questions[0];
    const second = input.sections[1]?.questions[0];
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

  it('rejects duplicate option ids and duplicate option text', () => {
    const duplicateIds = validSample('technical');
    const withDuplicateIds = allQuestions(duplicateIds).find(
      (question) => question.type === 'single_choice',
    );
    expect(withDuplicateIds?.type).toBe('single_choice');
    if (withDuplicateIds?.type !== 'single_choice') return;
    const [firstOption, secondOption] = withDuplicateIds.options;
    expect(firstOption).toBeDefined();
    expect(secondOption).toBeDefined();
    if (firstOption && secondOption) secondOption.id = firstOption.id;

    const idResult = testDefinitionSchema.safeParse(duplicateIds);
    expect(idResult.success).toBe(false);
    if (!idResult.success) {
      expect(idResult.error.issues.some((issue) => issue.message.includes('Duplicate option ID'))).toBe(
        true,
      );
    }

    const duplicateText = validSample('technical');
    const withDuplicateText = allQuestions(duplicateText).find(
      (question) => question.type === 'single_choice',
    );
    if (withDuplicateText?.type !== 'single_choice') return;
    const [textOne, textTwo] = withDuplicateText.options;
    if (textOne && textTwo) textTwo.text = textOne.text.toUpperCase();

    const textResult = testDefinitionSchema.safeParse(duplicateText);
    expect(textResult.success).toBe(false);
    if (!textResult.success) {
      expect(
        textResult.error.issues.some((issue) => issue.message.includes('Duplicate option text')),
      ).toBe(true);
    }
  });

  it('rejects a correct option that does not exist', () => {
    const input = validSample('general');
    const question = input.sections[0]?.questions[0];
    expect(question?.type).toBe('single_choice');
    if (question?.type === 'single_choice') question.correctOptionId = 'missing-option';

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => issue.message.includes('nonexistent option')),
      ).toBe(true);
    }
  });

  it('rejects incomplete matching and ordering answers', () => {
    const matching = validSample('technical');
    const match = allQuestions(matching).find(
      (question) => question.type === 'match_the_following',
    );
    expect(match?.type).toBe('match_the_following');
    if (match?.type === 'match_the_following') match.correctPairs.pop();
    const matchResult = testDefinitionSchema.safeParse(matching);
    expect(matchResult.success).toBe(false);
    if (!matchResult.success) {
      expect(
        matchResult.error.issues.some((issue) =>
          issue.message.includes('Every left item must be matched exactly once'),
        ),
      ).toBe(true);
    }

    const ordering = validSample('technical');
    const order = allQuestions(ordering).find((question) => question.type === 'ordering');
    expect(order?.type).toBe('ordering');
    if (order?.type === 'ordering') order.correctOrder.pop();
    const orderResult = testDefinitionSchema.safeParse(ordering);
    expect(orderResult.success).toBe(false);
    if (!orderResult.success) {
      expect(
        orderResult.error.issues.some((issue) =>
          issue.message.includes('Correct order must contain every item exactly once'),
        ),
      ).toBe(true);
    }
  });

  it('rejects question penalties above marks and passing marks above the total', () => {
    const penalty = validSample('general');
    const first = allQuestions(penalty)[0];
    expect(first).toBeDefined();
    if (!first) return;
    first.negativeMarks = first.marks + 1;
    const penaltyResult = testDefinitionSchema.safeParse(penalty);
    expect(penaltyResult.success).toBe(false);
    if (!penaltyResult.success) {
      expect(
        penaltyResult.error.issues.some((issue) =>
          issue.message.includes('Negative marks cannot exceed question marks'),
        ),
      ).toBe(true);
    }

    const passing = validSample('general');
    passing.passingMarks = computeTotalMarks(passing) + 1;
    const passingResult = testDefinitionSchema.safeParse(passing);
    expect(passingResult.success).toBe(false);
    if (!passingResult.success) {
      expect(
        passingResult.error.issues.some((issue) =>
          issue.message.includes('Passing marks cannot exceed total marks'),
        ),
      ).toBe(true);
    }
  });

  it('rejects declared total marks that disagree with the questions', () => {
    const input = validSample('general');
    input.totalMarks = computeTotalMarks(input) + 1;

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.message.includes('Declared total marks'))).toBe(
        true,
      );
    }
  });

  it('rejects partial scoring on a single-answer question type', () => {
    const input = validSample('technical');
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

  it('computes a stable preview and hashes content independently of the version number', async () => {
    const original = validSample('general');
    const preview = await buildPreview(original);
    expect(preview.stats.totalQuestions).toBe(8);
    expect(preview.stats.totalMarks).toBe(16);
    expect(preview.stats.sectionCount).toBe(2);
    expect(preview.contentHash).toMatch(/^[a-f0-9]{64}$/);

    const bumpedVersion = { ...original, version: original.version + 1 };
    const bumpedPreview = await buildPreview(bumpedVersion);
    expect(bumpedPreview.contentHash).toBe(preview.contentHash);

    const changedContent = { ...bumpedVersion, title: `${bumpedVersion.title} (revised)` };
    const changedPreview = await buildPreview(changedContent);
    expect(changedPreview.contentHash).not.toBe(preview.contentHash);
  });

  it('warns about missing explanations, tags, and remote images without rejecting the file', async () => {
    const input = validSample('general');
    for (const question of allQuestions(input)) delete question.explanation;
    input.tags = [];
    const first = allQuestions(input)[0];
    if (first) first.prompt += '\n\n![diagram](https://example.com/diagram.png)';

    const result = testDefinitionSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (!result.success) return;

    const warnings = collectTestWarnings(result.data).join(' ');
    expect(warnings).toMatch(/no explanation/i);
    expect(warnings).toMatch(/no tags/i);
    expect(warnings).toMatch(/remote images/i);
    expect((await buildPreview(result.data)).warnings).toEqual(collectTestWarnings(result.data));
  });
});
