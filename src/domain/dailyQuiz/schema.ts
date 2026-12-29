import { z } from 'zod';

export const DAILY_QUIZ_SCHEMA_VERSION = '1.0' as const;
export const DAILY_QUIZ_MIN_QUESTIONS_PER_SECTION = 1;
export const DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION = 100;
export const DAILY_QUIZ_MAX_TOTAL_QUESTIONS = 200;
export const DAILY_QUIZ_MAX_SECTIONS = 20;
export const DAILY_QUIZ_MARKS_PER_QUESTION = 1;
export const DAILY_QUIZ_NEGATIVE_MARKS = 0.25;
export const DAILY_QUIZ_DEFAULT_DURATION_SECONDS = 1_800;
export const DAILY_QUIZ_MIN_DURATION_SECONDS = 300;
export const DAILY_QUIZ_MAX_DURATION_SECONDS = 7_200;
export const DAILY_QUIZ_SECTION_KEYS = [
  'gk',
  'english',
  'generalAgriculture',
  'quantitativeAptitude',
] as const;
export type DailyQuizSectionKey = (typeof DAILY_QUIZ_SECTION_KEYS)[number];

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True only for a real Gregorian calendar date in YYYY-MM-DD form. */
export function isValidCalendarDate(value: string): boolean {
  const match = datePattern.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** The learner's local calendar date, not UTC, so the quiz changes at local midnight. */
export function localDateString(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Trims and collapses whitespace in a paper name. */
export function normalizePaperName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Stable URL/ID-safe slug for a paper name. "ASRB Prelims" becomes "asrb-prelims",
 * preserving the historical daily-quiz source IDs and giving every new paper its own
 * automatic Daily Quiz section ID.
 */
export function paperSlug(value: string): string {
  const slug = normalizePaperName(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'paper';
}

/**
 * Daily Quiz papers are stored by name rather than a fixed enum, so an uploaded paper
 * such as "ASRB Prelims" or "SSC CGL" automatically gets its own section.
 */
export const dailyQuizPaperSchema = z
  .string()
  .refine((value) => !hasControlCharacters(value), 'paper contains invalid characters')
  .transform((value) => normalizePaperName(value))
  .refine(
    (value) => value.length >= 2 && value.length <= 80,
    'paper must be between 2 and 80 characters',
  );

/** Subject / section titles for structured Daily Quiz payloads. */
export const dailyQuizSectionTitleSchema = z
  .string()
  .refine((value) => !hasControlCharacters(value), 'section title contains invalid characters')
  .transform((value) => normalizePaperName(value))
  .refine(
    (value) => value.length >= 2 && value.length <= 80,
    'section title must be between 2 and 80 characters',
  );

/** Stable local test source ID for one day's paper. */
export function dailyQuizSourceId(date: string, paper: string): string {
  return `daily-quiz-${date}-${paperSlug(paper)}`;
}

const nonEmptyText = (max: number) => z.string().trim().min(1).max(max);

export const dailyQuizQuestionSchema = z
  .object({
    prompt: nonEmptyText(5_000),
    options: z
      .array(nonEmptyText(1_000))
      .length(4, 'Each question must have exactly four options')
      .superRefine((options, ctx) => {
        const seen = new Set<string>();
        options.forEach((option, index) => {
          const key = option.trim().toLowerCase();
          if (seen.has(key)) {
            ctx.addIssue({
              code: 'custom',
              path: [index],
              message: 'Options within a question must be unique',
            });
          }
          seen.add(key);
        });
      }),
    correctOptionIndex: z
      .number()
      .int('correctOptionIndex must be an integer')
      .min(0, 'correctOptionIndex must be between 0 and 3')
      .max(3, 'correctOptionIndex must be between 0 and 3'),
    explanation: nonEmptyText(5_000).optional(),
    topic: nonEmptyText(80).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  })
  .strict();

export type DailyQuizQuestion = z.infer<typeof dailyQuizQuestionSchema>;

function sectionQuestionsSchema(name: string) {
  return z
    .array(dailyQuizQuestionSchema)
    .min(
      DAILY_QUIZ_MIN_QUESTIONS_PER_SECTION,
      `${name} must contain at least ${DAILY_QUIZ_MIN_QUESTIONS_PER_SECTION} question`,
    )
    .max(
      DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION,
      `${name} must contain at most ${DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION} questions`,
    );
}

export const dailyQuizStructuredSectionSchema = z
  .object({
    title: dailyQuizSectionTitleSchema,
    questions: sectionQuestionsSchema('questions'),
  })
  .strict();

export type DailyQuizStructuredSection = z.infer<typeof dailyQuizStructuredSectionSchema>;

export const dailyQuizPayloadSchema = z
  .object({
    schemaVersion: z.literal(DAILY_QUIZ_SCHEMA_VERSION),
    date: z
      .string()
      .regex(datePattern, 'date must use YYYY-MM-DD format')
      .refine(isValidCalendarDate, 'date must be a real calendar date'),
    paper: dailyQuizPaperSchema,
    title: z.string().trim().min(2).max(200).optional(),
    durationSeconds: z
      .number()
      .int('durationSeconds must be an integer')
      .min(DAILY_QUIZ_MIN_DURATION_SECONDS)
      .max(DAILY_QUIZ_MAX_DURATION_SECONDS)
      .optional(),
    gk: sectionQuestionsSchema('gk').optional(),
    english: sectionQuestionsSchema('english').optional(),
    generalAgriculture: sectionQuestionsSchema('generalAgriculture').optional(),
    quantitativeAptitude: sectionQuestionsSchema('quantitativeAptitude').optional(),
    sections: z
      .array(dailyQuizStructuredSectionSchema)
      .min(1, 'sections must contain at least one subject')
      .max(DAILY_QUIZ_MAX_SECTIONS, `sections must contain at most ${DAILY_QUIZ_MAX_SECTIONS} subjects`)
      .optional(),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const hasLegacy = DAILY_QUIZ_SECTION_KEYS.some((key) => payload[key] !== undefined);
    const hasStructured = payload.sections !== undefined;
    if (hasLegacy && hasStructured) {
      ctx.addIssue({
        code: 'custom',
        path: ['sections'],
        message: 'Use either the legacy section keys or "sections", not both',
      });
      return;
    }

    const groups: Array<{ path: Array<string | number>; label: string; questions: DailyQuizQuestion[] }> = [];
    if (hasStructured && payload.sections) {
      const seenTitles = new Set<string>();
      payload.sections.forEach((section, index) => {
        const key = section.title.toLowerCase();
        if (seenTitles.has(key)) {
          ctx.addIssue({
            code: 'custom',
            path: ['sections', index, 'title'],
            message: `Duplicate section title "${section.title}"`,
          });
        } else {
          seenTitles.add(key);
        }
        groups.push({
          path: ['sections', index, 'questions'],
          label: `sections.${index}.questions`,
          questions: section.questions,
        });
      });
    } else {
      for (const key of DAILY_QUIZ_SECTION_KEYS) {
        const questions = payload[key];
        if (questions) groups.push({ path: [key], label: key, questions });
      }
    }

    const seen = new Map<string, string>();
    let totalQuestions = 0;
    for (const group of groups) {
      totalQuestions += group.questions.length;
      group.questions.forEach((question, index) => {
        const key = question.prompt.trim().toLowerCase().replace(/\s+/g, ' ');
        const previous = seen.get(key);
        if (previous) {
          ctx.addIssue({
            code: 'custom',
            path: [...group.path, index, 'prompt'],
            message: `Duplicate question prompt (also appears in ${previous})`,
          });
        } else {
          seen.set(key, `${group.label}[${index}]`);
        }
      });
    }

    if (totalQuestions === 0) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'At least one Daily Quiz section with at least one question is required',
      });
    } else if (totalQuestions > DAILY_QUIZ_MAX_TOTAL_QUESTIONS) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: `Daily Quiz cannot contain more than ${DAILY_QUIZ_MAX_TOTAL_QUESTIONS} questions`,
      });
    }
  });

export type DailyQuizPayload = z.infer<typeof dailyQuizPayloadSchema>;

export interface DailyQuizValidationIssue {
  path: string;
  message: string;
}

export function validateDailyQuizPayload(input: unknown):
  | { ok: true; value: DailyQuizPayload }
  | { ok: false; errors: DailyQuizValidationIssue[] } {
  const parsed = dailyQuizPayloadSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      path:
        issue.path.length === 0
          ? '(root)'
          : issue.path
              .map((part) => (typeof part === 'number' ? `[${part}]` : String(part)))
              .join('.')
              .replace(/\.\[/g, '['),
      message: issue.message,
    })),
  };
}
