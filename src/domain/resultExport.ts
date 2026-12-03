import { z } from 'zod';
import type { AttemptResultRecord, AttemptWithContext, User } from '@/domain/entities';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import { questionTypes } from '@/domain/test/schema';

export const RESULT_EXPORT_TYPE = 'examforge-result' as const;
export const RESULT_EXPORT_SCHEMA_VERSION = '1.0' as const;

const jsonValueSchema = z.json();
const optionSchema = z.object({ id: z.string(), text: z.string() }).strict();
const itemSchema = z.object({ id: z.string(), text: z.string() }).strict();

const questionResultSchema = z
  .object({
    position: z.number().int().nonnegative(),
    questionId: z.string().min(1),
    type: z.enum(questionTypes),
    sectionId: z.string().min(1),
    prompt: z.string(),
    options: z.array(optionSchema).optional(),
    assertion: z.string().optional(),
    reason: z.string().optional(),
    leftItems: z.array(itemSchema).optional(),
    rightItems: z.array(itemSchema).optional(),
    items: z.array(itemSchema).optional(),
    selectedAnswer: jsonValueSchema,
    correctAnswer: jsonValueSchema,
    explanation: z.string().optional(),
    marksAwarded: z.number(),
    maximumMarks: z.number().nonnegative(),
    status: z.enum(['correct', 'incorrect', 'unanswered']),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    tags: z.array(z.string()),
  })
  .strict();

const sectionResultSchema = z
  .object({
    sectionId: z.string().min(1),
    sectionTitle: z.string(),
    questionCount: z.number().int().nonnegative(),
    correctCount: z.number().int().nonnegative(),
    incorrectCount: z.number().int().nonnegative(),
    unansweredCount: z.number().int().nonnegative(),
    marksEarned: z.number(),
    maximumMarks: z.number().nonnegative(),
    percentage: z.number().nonnegative(),
  })
  .strict();

export const resultExportSchema = z
  .object({
    exportSchemaVersion: z.literal(RESULT_EXPORT_SCHEMA_VERSION),
    exportType: z.literal(RESULT_EXPORT_TYPE),
    exportedAt: z.string().datetime(),
    application: z
      .object({
        name: z.literal('ExamForge'),
        version: z.string().min(1),
      })
      .strict(),
    user: z.object({ username: z.string().min(1) }).strict(),
    test: z
      .object({
        id: z.string().min(1),
        title: z.string().min(1),
        version: z.number().int().positive(),
        subject: z.string().min(1),
        totalQuestions: z.number().int().nonnegative(),
        maximumMarks: z.number().nonnegative(),
        durationSeconds: z.number().int().positive(),
      })
      .strict(),
    attempt: z
      .object({
        id: z.string().min(1),
        status: z.literal('submitted'),
        startedAt: z.string().datetime(),
        submittedAt: z.string().datetime(),
        timeTakenSeconds: z.number().int().nonnegative(),
        score: z.number(),
        maximumMarks: z.number().nonnegative(),
        percentage: z.number(),
        accuracy: z.number().nonnegative(),
        correctCount: z.number().int().nonnegative(),
        incorrectCount: z.number().int().nonnegative(),
        unansweredCount: z.number().int().nonnegative(),
      })
      .strict(),
    sectionResults: z.array(sectionResultSchema),
    questionResults: z.array(questionResultSchema),
  })
  .strict();

export type ResultExport = z.infer<typeof resultExportSchema>;

export function correctResponseFor(question: QuestionSnapshot): unknown {
  switch (question.type) {
    case 'single_choice':
    case 'assertion_reason':
      return { optionId: question.correctOptionId };
    case 'multiple_choice':
      return { optionIds: [...question.correctOptionIds] };
    case 'true_false':
      return { value: question.correctAnswer };
    case 'match_the_following':
      return {
        pairs: Object.fromEntries(
          question.correctPairs.map((pair) => [pair.leftId, pair.rightId]),
        ),
      };
    case 'ordering':
      return { order: [...question.correctOrder] };
  }
}

function questionContent(question: QuestionSnapshot): {
  options?: { id: string; text: string }[];
  assertion?: string;
  reason?: string;
  leftItems?: { id: string; text: string }[];
  rightItems?: { id: string; text: string }[];
  items?: { id: string; text: string }[];
} {
  switch (question.type) {
    case 'single_choice':
    case 'multiple_choice':
    case 'assertion_reason':
      return {
        options: question.options.map(({ id, text }) => ({ id, text })),
        ...(question.type === 'assertion_reason'
          ? { assertion: question.assertion, reason: question.reason }
          : {}),
      };
    case 'true_false':
      return {};
    case 'match_the_following':
      return {
        leftItems: question.leftItems.map(({ id, text }) => ({ id, text })),
        rightItems: question.rightItems.map(({ id, text }) => ({ id, text })),
      };
    case 'ordering':
      return { items: question.items.map(({ id, text }) => ({ id, text })) };
  }
}

function sectionPercentage(score: number, maximumMarks: number): number {
  return maximumMarks > 0 ? Math.round((score / maximumMarks) * 10000) / 100 : 0;
}

export interface BuildResultExportInput {
  context: AttemptWithContext;
  result: AttemptResultRecord;
  user: Pick<User, 'username'>;
  appVersion: string;
  exportedAt?: string;
}

export function buildResultExport(input: BuildResultExportInput): ResultExport {
  const { context, result, user } = input;
  const definition = context.testVersion.definition;
  const snapshots = new Map(context.questions.map((question) => [question.id, question]));
  const answers = new Map(
    context.answers.map((answer) => [answer.questionSnapshot.id, answer.answer]),
  );

  const questionResults = result.questionResults
    .map((questionResult) => {
      const snapshot = snapshots.get(questionResult.questionId);
      if (!snapshot) {
        throw new Error(`Result references missing historical question "${questionResult.questionId}"`);
      }
      return {
        position: questionResult.position,
        questionId: questionResult.questionId,
        type: snapshot.type,
        sectionId: questionResult.sectionId,
        prompt: snapshot.prompt,
        ...questionContent(snapshot),
        selectedAnswer: answers.get(questionResult.questionId) ?? null,
        correctAnswer: correctResponseFor(snapshot),
        ...(snapshot.explanation ? { explanation: snapshot.explanation } : {}),
        marksAwarded: questionResult.marksAwarded,
        maximumMarks: questionResult.maxMarks,
        status: questionResult.status,
        ...(snapshot.difficulty ? { difficulty: snapshot.difficulty } : {}),
        tags: [...snapshot.tags],
      };
    })
    .sort((a, b) => a.position - b.position);

  const sectionResults = result.sectionStats
    .map((section) => ({
      sectionId: section.sectionId,
      sectionTitle: section.title,
      questionCount: section.total,
      correctCount: section.correct,
      incorrectCount: section.incorrect,
      unansweredCount: section.unanswered,
      marksEarned: section.score,
      maximumMarks: section.maxScore,
      percentage: sectionPercentage(section.score, section.maxScore),
    }))
    .sort((a, b) => a.sectionId.localeCompare(b.sectionId));

  return resultExportSchema.parse({
    exportSchemaVersion: RESULT_EXPORT_SCHEMA_VERSION,
    exportType: RESULT_EXPORT_TYPE,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    application: { name: 'ExamForge', version: input.appVersion },
    user: { username: user.username },
    test: {
      id: definition.id,
      title: definition.title,
      version: context.testVersion.version,
      subject: definition.subject,
      totalQuestions: context.questions.length,
      maximumMarks: context.testVersion.totalMarks,
      durationSeconds: context.testVersion.durationSeconds,
    },
    attempt: {
      id: context.attempt.id,
      status: 'submitted',
      startedAt: context.attempt.startedAt,
      submittedAt: context.attempt.submittedAt ?? result.createdAt,
      timeTakenSeconds: result.timeTakenSeconds,
      score: result.totalScore,
      maximumMarks: result.maxScore,
      percentage: result.percentage,
      accuracy: result.accuracy,
      correctCount: result.correctCount,
      incorrectCount: result.incorrectCount,
      unansweredCount: result.unansweredCount,
    },
    sectionResults,
    questionResults,
  });
}

function safeSlug(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
  return slug || 'result';
}

export function resultExportFileName(payload: ResultExport): string {
  const stamp = payload.exportedAt.replace(/[:.]/g, '-').slice(0, 19);
  return `examforge-result-${safeSlug(payload.test.title)}-v${payload.test.version}-${stamp}.json`;
}

export function serialiseResultExport(payload: ResultExport): string {
  return `${JSON.stringify(resultExportSchema.parse(payload), null, 2)}\n`;
}
