import {
  DAILY_QUIZ_MAX_DURATION_SECONDS,
  DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION,
  DAILY_QUIZ_MAX_TOTAL_QUESTIONS,
  DAILY_QUIZ_MIN_DURATION_SECONDS,
  DAILY_QUIZ_SECTION_KEYS,
  dailyQuizPaperSchema,
  isValidCalendarDate,
  type DailyQuizSectionKey,
} from './schema';

export type DailyQuizPromptCounts = Record<DailyQuizSectionKey, number>;

export interface DailyQuizPromptInput {
  paper: string;
  date: string;
  durationSeconds: number;
  counts: DailyQuizPromptCounts;
}

export interface DailyQuizSectionPromptMeta {
  key: DailyQuizSectionKey;
  title: string;
  brief: string;
}

export const dailyQuizSectionPromptMeta: Record<DailyQuizSectionKey, DailyQuizSectionPromptMeta> = {
  gk: {
    key: 'gk',
    title: 'General Knowledge',
    brief:
      'General awareness, current affairs, history, geography, polity, economy, environment, and science.',
  },
  english: {
    key: 'english',
    title: 'English',
    brief:
      'Vocabulary, grammar, spelling, idioms, sentence correction, and short reading comprehension.',
  },
  generalAgriculture: {
    key: 'generalAgriculture',
    title: 'General Agriculture',
    brief: 'General agriculture and allied sciences.',
  },
  quantitativeAptitude: {
    key: 'quantitativeAptitude',
    title: 'Quantitative Aptitude',
    brief: 'Numerical ability, arithmetic, and quantitative aptitude.',
  },
};

/** Returns human-readable validation errors; an empty list means the input is valid. */
export function validateDailyQuizPromptInput(input: DailyQuizPromptInput): string[] {
  const errors: string[] = [];
  if (!dailyQuizPaperSchema.safeParse(input.paper).success) {
    errors.push('Choose an exam paper between 2 and 80 characters.');
  }
  if (!isValidCalendarDate(input.date)) {
    errors.push('Choose a valid quiz date.');
  }
  if (
    !Number.isInteger(input.durationSeconds) ||
    input.durationSeconds < DAILY_QUIZ_MIN_DURATION_SECONDS ||
    input.durationSeconds > DAILY_QUIZ_MAX_DURATION_SECONDS
  ) {
    errors.push(
      `Duration must be between ${DAILY_QUIZ_MIN_DURATION_SECONDS / 60} and ${DAILY_QUIZ_MAX_DURATION_SECONDS / 60} minutes.`,
    );
  }

  let total = 0;
  for (const key of DAILY_QUIZ_SECTION_KEYS) {
    const meta = dailyQuizSectionPromptMeta[key];
    const count = input.counts[key];
    if (!Number.isInteger(count) || count < 0 || count > DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION) {
      errors.push(
        `${meta.title} must be a whole number between 0 and ${DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION}.`,
      );
      continue;
    }
    total += count;
  }

  if (total < 1) {
    errors.push('Add at least one question in one section.');
  } else if (total > DAILY_QUIZ_MAX_TOTAL_QUESTIONS) {
    errors.push(`Total questions cannot exceed ${DAILY_QUIZ_MAX_TOTAL_QUESTIONS}.`);
  }
  return errors;
}

/**
 * Builds a ready-to-paste prompt with the exact starter JSON shape the Daily Quiz
 * upload endpoint expects. Only sections with a positive count are included.
 */
export function buildDailyQuizPrompt(input: DailyQuizPromptInput): string {
  const errors = validateDailyQuizPromptInput(input);
  if (errors.length > 0) throw new Error(errors[0]);

  const paper = dailyQuizPaperSchema.parse(input.paper);
  const included = DAILY_QUIZ_SECTION_KEYS.map((key) => ({
    ...dailyQuizSectionPromptMeta[key],
    count: input.counts[key],
  })).filter((section) => section.count > 0);
  const total = included.reduce((sum, section) => sum + section.count, 0);
  const minutes = input.durationSeconds / 60;
  const durationLabel = Number.isInteger(minutes) ? String(minutes) : minutes.toFixed(1);

  const sectionSchema = included
    .map(
      (section) =>
        `  "${section.key}": [ exactly ${section.count} question object${section.count === 1 ? '' : 's'} ]`,
    )
    .join(',\n');
  const sectionRequirements = included
    .map(
      (section) =>
        `- ${section.title} ("${section.key}"): exactly ${section.count} question${section.count === 1 ? '' : 's'}. ${section.brief}`,
    )
    .join('\n');
  const sectionKeys = included.map((section) => `"${section.key}"`).join(', ');

  return `You are an expert exam content setter for ExamForge. Generate a fresh Daily Quiz paper and return ONLY one valid JSON object matching the schema below. No markdown fences, no commentary, no trailing text.

EXAM PAPER: ${paper}
QUIZ DATE: ${input.date}
DURATION: ${input.durationSeconds} seconds (${durationLabel} minutes)
TOTAL QUESTIONS: ${total}

OUTPUT JSON SCHEMA (strict - unknown keys are rejected)
{
  "schemaVersion": "1.0",
  "date": "${input.date}",
  "paper": "${paper}",
  "title": "${paper} Daily Quiz - ${input.date}",
  "durationSeconds": ${input.durationSeconds},
${sectionSchema}
}

Each question object must be exactly:
{
  "prompt": "question text",
  "options": ["option A", "option B", "option C", "option D"],
  "correctOptionIndex": 0 | 1 | 2 | 3,
  "explanation": "short factual explanation",
  "topic": "short topic label",
  "difficulty": "easy" | "medium" | "hard"
}

SECTION REQUIREMENTS
${sectionRequirements}

HARD VALIDATION RULES
1. Include ONLY these section keys: ${sectionKeys}. Omit every other section key and do not add extra keys.
2. Each listed section must contain exactly the requested number of questions. Total questions must be ${total} (maximum allowed is ${DAILY_QUIZ_MAX_TOTAL_QUESTIONS}).
3. Every question must have exactly 4 distinct, non-empty options. "correctOptionIndex" must be an integer 0-3 pointing to the single correct option.
4. Prompts must be unique across the whole paper after ignoring case and extra spaces. NEVER repeat, paraphrase, or reuse questions from PREVIOUSLY ASKED QUESTIONS below.
5. Use only the allowed keys. Every prompt, explanation, topic, and option must be a non-empty string. Keep prompts under 500 characters, explanations under 300 characters, and topics under 80 characters.
6. Do not use markdown, LaTeX delimiters, HTML, or numbering inside option text. Do not write "all of the above" or "none of the above".
7. Every question is worth +1 mark for a correct answer and -0.25 for a wrong answer; unanswered questions score zero. Verify every fact, calculation, and grammar answer before finalising. Only one answer must be defensible under standard exam conventions.
8. Use current affairs only up to your reliable knowledge for ${input.date}; prefer stable, verifiable facts when recent events are uncertain.
9. Return ONLY the JSON object, ready to upload to the Daily Quiz endpoint.

PREVIOUSLY ASKED QUESTIONS (never repeat or closely paraphrase these; leave empty if none):
{{PREVIOUS_QUESTIONS}}`;
}
