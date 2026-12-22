import {
  computeQuestionStats,
  questionTypes,
  testDefinitionSchema,
  type TestDefinition,
} from '@/domain/test/schema';
import type {
  ImportValidationError,
  ImportValidationResult,
  ParseResult,
  TestPreview,
} from '@/domain/entities';
import { canonicalJson, sha256Hex } from '@/lib/hash';

function formatZodPath(path: PropertyKey[]): string {
  if (path.length === 0) return '(root)';
  return path
    .map((part) => (typeof part === 'number' ? `[${part}]` : String(part)))
    .join('.')
    .replace(/\.\[/g, '[');
}

export function parseTestJson(text: string): ParseResult<unknown> {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON';
    return { ok: false, errors: [{ path: '(json)', message }] };
  }
}

export function validateTestDefinition(input: unknown): ParseResult<TestDefinition> {
  const result = testDefinitionSchema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((issue) => ({
      path: formatZodPath(issue.path),
      message: issue.message,
    })),
  };
}

export function collectTestWarnings(test: TestDefinition): string[] {
  const warnings: string[] = [];
  const questions = test.sections.flatMap((section) => section.questions);

  if (test.totalMarks === undefined) {
    warnings.push('totalMarks was omitted; the computed total will be used.');
  }
  if (test.durationSeconds < 60) {
    warnings.push('Duration is under one minute. Confirm this is intentional.');
  }
  if (test.negativeMarking.enabled) {
    const tooHigh = questions.filter(
      (question) => (question.negativeMarks ?? test.negativeMarking.marks) > question.marks,
    );
    if (tooHigh.length > 0) {
      warnings.push(`${tooHigh.length} question(s) set negative marks above their own marks.`);
    }
  }
  if (test.shuffleOptions && test.sections.some((s) => s.questions.some((q) => q.type === 'assertion_reason'))) {
    warnings.push('Option shuffling is ignored for assertion–reason questions because their options are semantic.');
  }

  const withoutExplanation = questions.filter((question) => !question.explanation?.trim()).length;
  if (withoutExplanation > 0) {
    warnings.push(`${withoutExplanation} question(s) have no explanation; review mode will show none.`);
  }

  if (test.tags.length === 0) warnings.push('The test has no tags; topic analytics will be less specific.');

  const prompts = new Map<string, number>();
  questions.forEach((question) => {
    const key = question.prompt.trim().toLowerCase();
    prompts.set(key, (prompts.get(key) ?? 0) + 1);
  });
  const duplicatePrompts = [...prompts.values()].filter((count) => count > 1).length;
  if (duplicatePrompts > 0) warnings.push(`${duplicatePrompts} duplicate question prompt(s) found.`);

  const remoteImages = questions.filter((question) =>
    /!\[[^\]]*\]\((https?:[^)]+)\)/.test(question.prompt),
  ).length;
  if (remoteImages > 0) {
    warnings.push(
      `${remoteImages} question(s) use remote images; they will not be available offline unless cached. Prefer data URLs for offline tests.`,
    );
  }

  return warnings;
}

export async function buildPreview(
  test: TestDefinition,
  warnings: string[] = collectTestWarnings(test),
): Promise<TestPreview> {
  const stats = computeQuestionStats(test);
  // The version number identifies a snapshot; it is not part of the content identity.
  // Ignoring it lets an unchanged paper be detected and rejected even when the author
  // bumps the version number without editing a single question.
  const contentHash = await sha256Hex(canonicalJson({ ...test, version: 0 }));
  return {
    definition: test,
    stats: {
      ...stats,
      durationSeconds: test.durationSeconds,
      typeDistribution: questionTypes.map((type) => ({
        type,
        count: stats.typeDistribution[type],
      })),
    },
    warnings,
    contentHash,
  };
}

export function toImportErrors(error: unknown): ImportValidationError[] {
  if (error instanceof Error) return [{ path: '(import)', message: error.message }];
  return [{ path: '(import)', message: 'Unknown import error' }];
}

export async function inspectTestFile(
  text: string,
  existing?: { version: number; contentHash: string; createdAt: string },
): Promise<ImportValidationResult> {
  const parsed = parseTestJson(text);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };

  const validated = validateTestDefinition(parsed.value);
  if (!validated.ok) return { ok: false, errors: validated.errors };

  const preview = await buildPreview(validated.value);
  const identical =
    existing !== undefined &&
    existing.version === validated.value.version &&
    existing.contentHash === preview.contentHash;

  return {
    ok: true,
    errors: [],
    preview,
    existingImport: existing
      ? {
          version: existing.version,
          createdAt: existing.createdAt,
          identical,
          importedByCurrentUser: true,
        }
      : undefined,
  };
}

export function parseImportText(text: string): ParseResult<TestDefinition> {
  const parsed = parseTestJson(text);
  if (!parsed.ok) return parsed;
  return validateTestDefinition(parsed.value);
}
