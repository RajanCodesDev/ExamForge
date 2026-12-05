import { z } from 'zod';
import { AppError } from '@/domain/errors';
import {
  computeTotalMarks,
  SCHEMA_VERSION,
  testDefinitionSchema,
  type Question,
  type TestDefinition,
  type TestSection,
} from '@/domain/test/schema';
import { defaultDifficulty, type AiGenerationInput } from './types';

const optionTextSchema = z.string().trim().min(1).max(1_000);
const promptTextSchema = z.string().trim().min(3).max(2_000);

const singleChoiceDraftSchema = z.object({
  type: z.literal('single_choice'),
  prompt: promptTextSchema,
  options: z.array(optionTextSchema).min(2).max(6),
  // Validated against the actual option count while building the question, so one bad
  // index drops that question instead of rejecting the whole paper.
  correctOptionIndex: z.number().int().min(0).max(100),
  explanation: z.string().trim().max(4_000).optional(),
  marks: z.number().optional(),
});

const trueFalseDraftSchema = z.object({
  type: z.literal('true_false'),
  prompt: promptTextSchema,
  correctAnswer: z.boolean(),
  explanation: z.string().trim().max(4_000).optional(),
  marks: z.number().optional(),
});

const questionDraftSchema = z.discriminatedUnion('type', [
  singleChoiceDraftSchema,
  trueFalseDraftSchema,
]);

const sectionDraftSchema = z.object({
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2_000).optional(),
  questions: z.array(questionDraftSchema).min(1).max(100),
});

const examDraftSchema = z.object({
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2_000).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  sections: z.array(sectionDraftSchema).min(1).max(12),
});

const refusalDraftSchema = z.object({
  error: z.string().trim().min(1).max(400),
});

const draftSchema = z.union([refusalDraftSchema, examDraftSchema]);

function extractJsonObject(text: string): string {
  let value = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)```\s*$/i.exec(value);
  if (fenced?.[1]) value = fenced[1].trim();
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');
  if (start >= 0 && end > start) return value.slice(start, end + 1);
  return value;
}

/** Keeps line breaks for question maths/Markdown but removes control characters. */
function cleanText(value: string | undefined, maxLength: number): string {
  if (!value) return '';
  return value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLength);
}

function cleanInline(value: string | undefined, maxLength: number): string {
  return cleanText(value, maxLength).replace(/\s+/g, ' ').trim();
}

function optionId(index: number): string {
  return String.fromCharCode(65 + index);
}

function modeLabel(mode: AiGenerationInput['mode']): string {
  switch (mode) {
    case 'new_exam':
      return 'brand-new exam';
    case 'weak_areas':
      return 'weak-area practice';
    case 'unit_test':
      return 'unit test';
    case 'subject_test':
      return 'subject test';
  }
}

function buildTags(
  draft: z.infer<typeof examDraftSchema>,
  input: AiGenerationInput,
): string[] {
  const candidates = [
    ...(draft.tags ?? []),
    input.subject,
    input.chapter,
    input.mode.replace(/_/g, '-'),
    'ai-generated',
  ];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const candidate of candidates) {
    const tag = cleanInline(candidate, 50);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 10) break;
  }
  return tags;
}

function buildQuestion(
  draft: z.infer<typeof questionDraftSchema>,
  index: number,
  difficulty: AiGenerationInput['difficulty'],
): Question | null {
  const prompt = cleanText(draft.prompt, 2_000);
  if (prompt.length < 3) return null;

  const common = {
    id: `q-${index + 1}`,
    prompt,
    marks: 1,
    tags: [],
    ...(difficulty === 'mixed' ? {} : { difficulty }),
    ...(draft.explanation ? { explanation: cleanText(draft.explanation, 4_000) } : {}),
  };

  if (draft.type === 'true_false') {
    return { ...common, type: 'true_false', correctAnswer: draft.correctAnswer };
  }

  const texts = draft.options.map((option) => cleanInline(option, 1_000));
  if (texts.some((text) => text.length === 0)) return null;
  const seen = new Set<string>();
  for (const text of texts) {
    const key = text.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
  }
  if (draft.correctOptionIndex >= texts.length) return null;

  return {
    ...common,
    type: 'single_choice',
    options: texts.map((text, optionIndex) => ({ id: optionId(optionIndex), text })),
    correctOptionId: optionId(draft.correctOptionIndex),
  };
}

export function makeGeneratedTestId(input: AiGenerationInput, now = Date.now()): string {
  const source = input.subject?.trim() || input.chapter?.trim() || modeLabel(input.mode);
  const slug = source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `ai-${slug || 'exam'}-${now.toString(36)}`;
}

export interface ParseAiOutputOptions {
  testId: string;
}

export interface ParsedAiOutput {
  definition: TestDefinition;
  warnings: string[];
}

/**
 * The model only supplies content. IDs, marks, version, duration, scoring, and flags are
 * generated here, so even a successful prompt injection cannot choose unsafe settings or
 * collide with existing rows.
 */
export function parseAiGeneratedTest(
  text: string,
  input: AiGenerationInput,
  options: ParseAiOutputOptions,
): ParsedAiOutput {
  let raw: unknown;
  try {
    raw = JSON.parse(extractJsonObject(text)) as unknown;
  } catch {
    throw new AppError(
      'The AI returned text that was not valid JSON. Try again, or choose a model that supports JSON mode.',
      'ai_invalid_output',
    );
  }

  const parsed = draftSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 3)
      .map((issue) => issue.message)
      .join(' ');
    throw new AppError(
      `The AI response did not match the required exam shape. ${detail || 'Try again.'}`,
      'ai_invalid_output',
    );
  }

  if ('error' in parsed.data) {
    throw new AppError(
      `The AI declined this request: ${cleanInline(parsed.data.error, 300)}`,
      'ai_refused',
    );
  }

  const draft = parsed.data;
  const requested = Math.max(3, Math.min(50, input.questionCount));
  const warnings: string[] = [];
  const promptKeys = new Set<string>();
  let kept = 0;
  let skipped = 0;
  let duplicates = 0;

  const sections: TestSection[] = [];
  for (const [sectionIndex, section] of draft.sections.entries()) {
    if (kept >= requested) break;
    const questions: Question[] = [];
    for (const questionDraft of section.questions) {
      if (kept >= requested) break;
      const question = buildQuestion(questionDraft, kept, input.difficulty);
      if (!question) {
        skipped += 1;
        continue;
      }
      const key = question.prompt.toLowerCase();
      if (promptKeys.has(key)) {
        duplicates += 1;
        continue;
      }
      promptKeys.add(key);
      questions.push(question);
      kept += 1;
    }
    if (questions.length > 0) {
      sections.push({
        id: `sec-${sectionIndex + 1}`,
        title: cleanInline(section.title, 200) || `Section ${sectionIndex + 1}`,
        ...(section.description
          ? { description: cleanText(section.description, 2_000) }
          : {}),
        questions,
      });
    }
  }

  if (sections.length === 0) {
    throw new AppError(
      'The AI did not return any usable questions. Try again with a different model or fewer constraints.',
      'ai_invalid_output',
    );
  }

  if (skipped > 0) {
    warnings.push(
      `${skipped} question(s) were dropped because they were incomplete, malformed, or had invalid options.`,
    );
  }
  if (duplicates > 0) {
    warnings.push(`${duplicates} duplicate question(s) were removed.`);
  }
  if (kept < requested) {
    warnings.push(
      `The model returned ${kept} usable question(s) out of ${requested} requested. Review the paper before using it.`,
    );
  }

  const subject = cleanInline(input.subject, 120) || 'General';
  const fallbackTitle = `${subject} ${modeLabel(input.mode)}`;
  const title = cleanInline(draft.title, 200) || fallbackTitle;
  const description =
    cleanText(draft.description, 2_000) ||
    `${modeLabel(input.mode)} on ${subject}, generated with your own AI key. Review the questions before use.`;

  const definition: TestDefinition = {
    schemaVersion: SCHEMA_VERSION,
    id: options.testId,
    version: 1,
    title,
    description,
    category: subject,
    subject,
    difficulty: defaultDifficulty(input.difficulty),
    durationSeconds: input.durationMinutes * 60,
    passingMarks: 0,
    totalMarks: 0,
    negativeMarking: { enabled: false, marks: 0 },
    shuffleQuestions: false,
    shuffleOptions: true,
    scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
    language: 'en',
    tags: buildTags(draft, input),
    instructions: 'Answer every question. Each question carries 1 mark.',
    sections,
  };
  definition.totalMarks = computeTotalMarks(definition);
  definition.passingMarks = Math.ceil(definition.totalMarks * 0.4);

  const validated = testDefinitionSchema.safeParse(definition);
  if (!validated.success) {
    const detail = validated.error.issues
      .slice(0, 3)
      .map((issue) => issue.message)
      .join(' ');
    throw new AppError(
      `The generated test failed validation and was not imported. ${detail}`,
      'ai_invalid_output',
    );
  }

  return { definition: validated.data, warnings };
}
