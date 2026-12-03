import { z } from 'zod';
import type { AttemptResultRecord, AttemptWithContext, User } from '@/domain/entities';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import { questionTypes } from '@/domain/test/schema';
import { isPassed } from '@/domain/scoring';

export const RESULT_EXPORT_FORMAT = 'examforge-result' as const;
export const RESULT_EXPORT_VERSION = 1 as const;

const jsonAnswerSchema = z.json();

const questionExportSchema = z
  .object({
    position: z.number().int().nonnegative(),
    questionId: z.string().min(1),
    type: z.enum(questionTypes),
    sectionId: z.string().min(1),
    sectionTitle: z.string(),
    tags: z.array(z.string()),
    prompt: z.string(),
    maxMarks: z.number(),
    status: z.enum(['correct', 'incorrect', 'unanswered']),
    marksAwarded: z.number(),
    isPartial: z.boolean(),
    selectedAnswer: jsonAnswerSchema,
    correctAnswer: jsonAnswerSchema,
    explanation: z.string().optional(),
  })
  .strict();

export const resultExportSchema = z
  .object({
    format: z.literal(RESULT_EXPORT_FORMAT),
    formatVersion: z.literal(RESULT_EXPORT_VERSION),
    exportedAt: z.string().datetime(),
    appVersion: z.string().min(1),
    profile: z
      .object({
        username: z.string().min(1),
        profileCode: z.string().min(1),
      })
      .strict(),
    test: z
      .object({
        id: z.string().min(1),
        title: z.string().min(1),
        subject: z.string().min(1),
        category: z.string().min(1),
        difficulty: z.enum(['easy', 'medium', 'hard']),
        version: z.number().int().positive(),
        contentHash: z.string().min(1),
        durationSeconds: z.number().int().positive(),
        passingMarks: z.number().nonnegative(),
        totalMarks: z.number().nonnegative(),
      })
      .strict(),
    attempt: z
      .object({
        startedAt: z.string().datetime(),
        submittedAt: z.string().datetime(),
        submittedVia: z.enum(['manual', 'timer']),
        durationSeconds: z.number().int().positive(),
        timeTakenSeconds: z.number().int().nonnegative(),
      })
      .strict(),
    result: z
      .object({
        totalScore: z.number(),
        maxScore: z.number().nonnegative(),
        percentage: z.number(),
        passed: z.boolean(),
        correctCount: z.number().int().nonnegative(),
        incorrectCount: z.number().int().nonnegative(),
        unansweredCount: z.number().int().nonnegative(),
        accuracy: z.number().nonnegative(),
      })
      .strict(),
    sections: z.array(
      z
        .object({
          sectionId: z.string(),
          title: z.string(),
          total: z.number().int().nonnegative(),
          correct: z.number().int().nonnegative(),
          incorrect: z.number().int().nonnegative(),
          unanswered: z.number().int().nonnegative(),
          score: z.number(),
          maxScore: z.number().nonnegative(),
        })
        .strict(),
    ),
    topics: z.array(
      z
        .object({
          topic: z.string(),
          total: z.number().int().nonnegative(),
          correct: z.number().int().nonnegative(),
          incorrect: z.number().int().nonnegative(),
          unanswered: z.number().int().nonnegative(),
          score: z.number(),
          maxScore: z.number().nonnegative(),
        })
        .strict(),
    ),
    questions: z.array(questionExportSchema),
  })
  .strict();

export type ResultExport = z.infer<typeof resultExportSchema>;

/**
 * The correct response is derived from the immutable per-attempt snapshot, not from the
 * current test row. `selectedAnswer` is copied from the stored result and may be null.
 */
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
    default: {
      const exhaustive: never = question;
      throw new Error(`Unsupported question type: ${JSON.stringify(exhaustive)}`);
    }
  }
}

export interface BuildResultExportInput {
  context: AttemptWithContext;
  result: AttemptResultRecord;
  user: Pick<User, 'username' | 'profileCode'>;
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

  const questions = result.questionResults
    .map((questionResult) => {
      const snapshot = snapshots.get(questionResult.questionId);
      if (!snapshot) {
        throw new Error(
          `Result references question "${questionResult.questionId}" which is not in the attempt snapshot`,
        );
      }
      const answer = answers.get(questionResult.questionId) ?? null;
      return {
        position: questionResult.position,
        questionId: questionResult.questionId,
        type: snapshot.type,
        sectionId: questionResult.sectionId,
        sectionTitle: questionResult.sectionTitle,
        tags: [...questionResult.tags],
        prompt: snapshot.prompt,
        maxMarks: questionResult.maxMarks,
        status: questionResult.status,
        marksAwarded: questionResult.marksAwarded,
        isPartial: questionResult.isPartial,
        selectedAnswer: answer as z.infer<typeof jsonAnswerSchema>,
        correctAnswer: correctResponseFor(snapshot) as z.infer<typeof jsonAnswerSchema>,
        ...(snapshot.explanation ? { explanation: snapshot.explanation } : {}),
      };
    })
    .sort((a, b) => a.position - b.position);

  const payload = {
    format: RESULT_EXPORT_FORMAT,
    formatVersion: RESULT_EXPORT_VERSION,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    appVersion: input.appVersion,
    profile: { username: user.username, profileCode: user.profileCode },
    test: {
      id: definition.id,
      title: definition.title,
      subject: definition.subject,
      category: definition.category,
      difficulty: definition.difficulty,
      version: context.testVersion.version,
      contentHash: context.testVersion.contentHash,
      durationSeconds: context.testVersion.durationSeconds,
      passingMarks: definition.passingMarks,
      totalMarks: context.testVersion.totalMarks,
    },
    attempt: {
      startedAt: context.attempt.startedAt,
      submittedAt: context.attempt.submittedAt ?? result.createdAt,
      submittedVia: context.attempt.submittedVia ?? 'manual',
      durationSeconds: context.attempt.durationSeconds,
      timeTakenSeconds: result.timeTakenSeconds,
    },
    result: {
      totalScore: result.totalScore,
      maxScore: result.maxScore,
      percentage: result.percentage,
      passed: isPassed(result.percentage, result.totalScore, definition.passingMarks),
      correctCount: result.correctCount,
      incorrectCount: result.incorrectCount,
      unansweredCount: result.unansweredCount,
      accuracy: result.accuracy,
    },
    sections: result.sectionStats.map((section) => ({ ...section })),
    topics: result.topicStats.map((topic) => ({ ...topic })),
    questions,
  };

  // Validation is part of construction: a caller can never serialise a payload that
  // does not satisfy the published schema.
  return resultExportSchema.parse(payload);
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
  const validated = resultExportSchema.parse(payload);
  // JSON.stringify preserves Unicode; no escaping or ASCII coercion is applied.
  return `${JSON.stringify(validated, null, 2)}\n`;
}
