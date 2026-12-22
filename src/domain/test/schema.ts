import { z } from 'zod';

export const SCHEMA_VERSION = '1.0' as const;

export const questionTypes = [
  'single_choice',
  'multiple_choice',
  'true_false',
  'assertion_reason',
  'match_the_following',
  'ordering',
] as const;

export type QuestionType = (typeof questionTypes)[number];

export const difficultyLevels = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof difficultyLevels)[number];

/**
 * Exam sections used to organize the library. These labels are library metadata stored
 * on the `tests` row, not part of the versioned JSON definition, so assigning an exam
 * never changes a test's content hash or immutable version history.
 */
export const examCategories = ['ASRB Prelims', 'ASRB Mains', 'NET English'] as const;
export type ExamCategory = (typeof examCategories)[number];

export function isExamCategory(value: unknown): value is ExamCategory {
  return typeof value === 'string' && (examCategories as readonly string[]).includes(value);
}

const idSchema = z
  .string()
  .trim()
  .min(1, 'ID must not be empty')
  .max(80, 'ID must be at most 80 characters')
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/, 'ID may contain letters, digits, dot, underscore, colon, and hyphen');

const shortText = z.string().trim().min(1).max(200);
const longText = z.string().trim().min(1).max(20_000);

export const optionSchema = z
  .object({
    id: idSchema,
    text: z.string().trim().min(1, 'Option text must not be empty').max(5_000),
  })
  .strict();

export const labelledItemSchema = z
  .object({
    id: idSchema,
    text: z.string().trim().min(1).max(5_000),
  })
  .strict();

export const scoringRuleSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('all_or_nothing') }).strict(),
  z
    .object({
      mode: z.literal('partial'),
      wrongOptionPenalty: z.number().min(0).max(1).default(0),
    })
    .strict(),
]);

export type ScoringRule = z.infer<typeof scoringRuleSchema>;

const baseQuestionSchema = z
  .object({
    id: idSchema,
    prompt: longText,
    explanation: z.string().trim().max(20_000).optional(),
    marks: z.number().positive().max(1_000),
    negativeMarks: z.number().min(0).max(1_000).optional(),
    difficulty: z.enum(difficultyLevels).optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
    scoring: scoringRuleSchema.optional(),
  })
  .strict();

export const singleChoiceQuestionSchema = baseQuestionSchema
  .extend({
    type: z.literal('single_choice'),
    options: z.array(optionSchema).min(2).max(26),
    correctOptionId: idSchema,
  })
  .strict();

export const multipleChoiceQuestionSchema = baseQuestionSchema
  .extend({
    type: z.literal('multiple_choice'),
    options: z.array(optionSchema).min(2).max(26),
    correctOptionIds: z.array(idSchema).min(1).max(26),
  })
  .strict();

export const trueFalseQuestionSchema = baseQuestionSchema
  .extend({
    type: z.literal('true_false'),
    correctAnswer: z.boolean(),
  })
  .strict();

export const assertionReasonQuestionSchema = baseQuestionSchema
  .extend({
    type: z.literal('assertion_reason'),
    assertion: longText,
    reason: longText,
    options: z.array(optionSchema).min(2).max(26),
    correctOptionId: idSchema,
  })
  .strict();

export const matchingPairSchema = z.object({ leftId: idSchema, rightId: idSchema }).strict();

export const matchQuestionSchema = baseQuestionSchema
  .extend({
    type: z.literal('match_the_following'),
    leftItems: z.array(labelledItemSchema).min(2).max(20),
    rightItems: z.array(labelledItemSchema).min(2).max(20),
    correctPairs: z.array(matchingPairSchema).min(1),
  })
  .strict();

export const orderingQuestionSchema = baseQuestionSchema
  .extend({
    type: z.literal('ordering'),
    items: z.array(labelledItemSchema).min(2).max(30),
    correctOrder: z.array(idSchema).min(2),
  })
  .strict();

export const questionSchema = z.discriminatedUnion('type', [
  singleChoiceQuestionSchema,
  multipleChoiceQuestionSchema,
  trueFalseQuestionSchema,
  assertionReasonQuestionSchema,
  matchQuestionSchema,
  orderingQuestionSchema,
]);

export type Question = z.infer<typeof questionSchema>;
export type SingleChoiceQuestion = z.infer<typeof singleChoiceQuestionSchema>;
export type MultipleChoiceQuestion = z.infer<typeof multipleChoiceQuestionSchema>;
export type TrueFalseQuestion = z.infer<typeof trueFalseQuestionSchema>;
export type AssertionReasonQuestion = z.infer<typeof assertionReasonQuestionSchema>;
export type MatchQuestion = z.infer<typeof matchQuestionSchema>;
export type OrderingQuestion = z.infer<typeof orderingQuestionSchema>;
export type Option = z.infer<typeof optionSchema>;
export type LabelledItem = z.infer<typeof labelledItemSchema>;
export type MatchingPair = z.infer<typeof matchingPairSchema>;

export const sectionSchema = z
  .object({
    id: idSchema,
    title: shortText,
    description: z.string().trim().max(2_000).optional(),
    questions: z.array(questionSchema).min(1, 'A section must contain at least one question'),
  })
  .strict();

export type TestSection = z.infer<typeof sectionSchema>;

const negativeMarkingSchema = z
  .object({
    enabled: z.boolean(),
    marks: z.number().min(0).max(1_000),
  })
  .strict();

export const testDefinitionSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Test ID may contain letters, digits, dot, underscore, and hyphen'),
    version: z.number().int().min(1).max(100_000),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(5_000).default(''),
    category: shortText,
    subject: shortText,
    difficulty: z.enum(difficultyLevels),
    durationSeconds: z.number().int().min(10).max(86_400),
    passingMarks: z.number().min(0).max(100_000),
    totalMarks: z.number().positive().max(1_000_000).optional(),
    negativeMarking: negativeMarkingSchema.default({ enabled: false, marks: 0 }),
    shuffleQuestions: z.boolean().default(false),
    shuffleOptions: z.boolean().default(false),
    scoring: z
      .object({
        mode: z.enum(['all_or_nothing', 'partial']).default('all_or_nothing'),
        wrongOptionPenalty: z.number().min(0).max(1).default(0),
      })
      .strict()
      .default({ mode: 'all_or_nothing', wrongOptionPenalty: 0 }),
    language: z.enum(['en', 'hi', 'bilingual']).default('en'),
    tags: z.array(z.string().trim().min(1).max(50)).max(50).default([]),
    instructions: z.string().trim().max(10_000).optional(),
    sections: z.array(sectionSchema).min(1, 'A test must contain at least one section'),
  })
  .strict()
  .superRefine(validateTestDefinition);

export type TestDefinition = z.infer<typeof testDefinitionSchema>;

function addIssue(
  ctx: z.RefinementCtx,
  path: (string | number)[],
  message: string,
): void {
  ctx.addIssue({ code: 'custom', path, message });
}

function assertUnique<T>(
  ctx: z.RefinementCtx,
  values: readonly T[],
  path: (string | number)[],
  label: string,
): void {
  const seen = new Set<T>();
  values.forEach((value, index) => {
    if (seen.has(value)) {
      addIssue(ctx, [...path, index], `Duplicate ${label}: ${String(value)}`);
    }
    seen.add(value);
  });
}

function validateOptionIds(
  ctx: z.RefinementCtx,
  options: readonly { id: string; text: string }[],
  path: (string | number)[],
): void {
  assertUnique(ctx, options.map((option) => option.id), path, 'option ID');
  const texts = options.map((option) => option.text.trim().toLowerCase());
  const seenTexts = new Set<string>();
  texts.forEach((text, index) => {
    if (seenTexts.has(text)) {
      addIssue(ctx, [...path, index, 'text'], 'Duplicate option text in the same question');
    }
    seenTexts.add(text);
  });
}

/**
 * Cross-field validation. These are the rules Zod's field shapes cannot express.
 * Any issue here blocks the whole import; imports are never partial.
 */
function validateTestDefinition(value: TestDefinition, ctx: z.RefinementCtx): void {
  if (value.passingMarks > 0 && value.passingMarks > computeTotalMarks(value)) {
    addIssue(ctx, ['passingMarks'], 'Passing marks cannot exceed total marks');
  }

  if (value.negativeMarking.enabled && value.negativeMarking.marks === 0) {
    addIssue(ctx, ['negativeMarking', 'marks'], 'Negative marking is enabled but its marks value is zero');
  }

  const sectionIds = value.sections.map((section) => section.id);
  assertUnique(ctx, sectionIds, ['sections'], 'section ID');

  const questionIds = value.sections.flatMap((section) =>
    section.questions.map((question) => question.id),
  );
  assertUnique(ctx, questionIds, ['sections'], 'question ID across the test');

  value.sections.forEach((section, sectionIndex) => {
    section.questions.forEach((question, questionIndex) => {
      const basePath = ['sections', sectionIndex, 'questions', questionIndex];

      if (question.negativeMarks !== undefined && question.negativeMarks > question.marks) {
        addIssue(ctx, [...basePath, 'negativeMarks'], 'Negative marks cannot exceed question marks');
      }

      const partialRequested = question.scoring?.mode === 'partial' || value.scoring.mode === 'partial';
      if (partialRequested && ['single_choice', 'true_false', 'assertion_reason'].includes(question.type)) {
        addIssue(ctx, [...basePath, 'scoring'], 'Partial scoring is not supported for this question type');
      }

      if (question.type === 'single_choice' || question.type === 'assertion_reason') {
        validateOptionIds(ctx, question.options, [...basePath, 'options']);
        if (!question.options.some((option) => option.id === question.correctOptionId)) {
          addIssue(ctx, [...basePath, 'correctOptionId'], 'Correct answer references a nonexistent option');
        }
        return;
      }

      if (question.type === 'multiple_choice') {
        validateOptionIds(ctx, question.options, [...basePath, 'options']);
        assertUnique(ctx, question.correctOptionIds, [...basePath, 'correctOptionIds'], 'correct option ID');
        question.correctOptionIds.forEach((correctId, index) => {
          if (!question.options.some((option) => option.id === correctId)) {
            addIssue(
              ctx,
              [...basePath, 'correctOptionIds', index],
              'Correct answer references a nonexistent option',
            );
          }
        });
        return;
      }

      if (question.type === 'match_the_following') {
        const leftIds = question.leftItems.map((item) => item.id);
        const rightIds = question.rightItems.map((item) => item.id);
        assertUnique(ctx, leftIds, [...basePath, 'leftItems'], 'left item ID');
        assertUnique(ctx, rightIds, [...basePath, 'rightItems'], 'right item ID');
        assertUnique(
          ctx,
          question.correctPairs.map((pair) => pair.leftId),
          [...basePath, 'correctPairs'],
          'matched left item',
        );
        assertUnique(
          ctx,
          question.correctPairs.map((pair) => pair.rightId),
          [...basePath, 'correctPairs'],
          'matched right item',
        );
        question.correctPairs.forEach((pair, pairIndex) => {
          if (!leftIds.includes(pair.leftId)) {
            addIssue(ctx, [...basePath, 'correctPairs', pairIndex, 'leftId'], 'Pair references a nonexistent left item');
          }
          if (!rightIds.includes(pair.rightId)) {
            addIssue(ctx, [...basePath, 'correctPairs', pairIndex, 'rightId'], 'Pair references a nonexistent right item');
          }
        });
        if (question.correctPairs.length !== leftIds.length) {
          addIssue(ctx, [...basePath, 'correctPairs'], 'Every left item must be matched exactly once');
        }
        return;
      }

      if (question.type === 'ordering') {
        const itemIds = question.items.map((item) => item.id);
        assertUnique(ctx, itemIds, [...basePath, 'items'], 'ordering item ID');
        assertUnique(ctx, question.correctOrder, [...basePath, 'correctOrder'], 'ordered item ID');
        if (question.correctOrder.length !== itemIds.length) {
          addIssue(ctx, [...basePath, 'correctOrder'], 'Correct order must contain every item exactly once');
        }
        question.correctOrder.forEach((id, index) => {
          if (!itemIds.includes(id)) {
            addIssue(ctx, [...basePath, 'correctOrder', index], 'Correct order references a nonexistent item');
          }
        });
      }
    });
  });

  const computed = computeTotalMarks(value);
  if (value.totalMarks !== undefined && Math.abs(value.totalMarks - computed) > 0.001) {
    addIssue(
      ctx,
      ['totalMarks'],
      `Declared total marks (${value.totalMarks}) do not match the sum of question marks (${computed})`,
    );
  }
}

export function computeTotalMarks(test: Pick<TestDefinition, 'sections'>): number {
  return test.sections.reduce(
    (sum, section) =>
      sum + section.questions.reduce((sectionSum, question) => sectionSum + question.marks, 0),
    0,
  );
}

export function computeQuestionStats(test: Pick<TestDefinition, 'sections'>) {
  const questions = test.sections.flatMap((section) => section.questions);
  const typeDistribution = Object.fromEntries(questionTypes.map((type) => [type, 0])) as Record<
    QuestionType,
    number
  >;
  for (const question of questions) {
    typeDistribution[question.type] += 1;
  }
  return {
    totalQuestions: questions.length,
    sectionCount: test.sections.length,
    totalMarks: computeTotalMarks(test),
    typeDistribution,
  };
}

export function parseTestDefinition(input: unknown) {
  return testDefinitionSchema.safeParse(input);
}
