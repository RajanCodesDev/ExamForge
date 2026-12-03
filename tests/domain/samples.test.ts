import { describe, expect, it } from 'vitest';
import { exampleResultExport, exampleResultExportJson } from '@/domain/helpExamples';
import { resultExportSchema } from '@/domain/resultExport';
import { computeTotalMarks, testDefinitionSchema } from '@/domain/test/schema';
import { testSamples } from '@/domain/test/samples';

describe('shared in-app samples', () => {
  it('publishes four valid samples that match their serialised JSON', () => {
    expect(testSamples.map((sample) => sample.key)).toEqual([
      'basic',
      'multiple',
      'all-types',
      'ugc-net',
    ]);

    for (const sample of testSamples) {
      const parsed = testDefinitionSchema.parse(sample.definition);
      expect(parsed.schemaVersion).toBe('1.0');
      expect(parsed.totalMarks).toBe(computeTotalMarks(parsed));
      expect(JSON.parse(sample.json)).toEqual(sample.definition);
    }
  });

  it('covers every question type in the all-types sample', () => {
    const allTypes = testSamples.find((sample) => sample.key === 'all-types');
    if (!allTypes) throw new Error('Missing all-types sample');
    const types = allTypes.definition.sections.flatMap((section) =>
      section.questions.map((question) => question.type),
    );
    expect(new Set(types)).toEqual(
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
});

describe('help examples', () => {
  it('ships a complete result export that satisfies the published schema', () => {
    expect(resultExportSchema.safeParse(exampleResultExport).success).toBe(true);
    expect(JSON.parse(exampleResultExportJson)).toEqual(exampleResultExport);
    expect(exampleResultExportJson).not.toMatch(/password|pin_hash|password_hash/i);
  });
});
