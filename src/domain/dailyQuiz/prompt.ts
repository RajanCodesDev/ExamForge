import {
  DAILY_QUIZ_MAX_DURATION_SECONDS,
  DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION,
  DAILY_QUIZ_MAX_SECTIONS,
  DAILY_QUIZ_MAX_TOTAL_QUESTIONS,
  DAILY_QUIZ_MIN_DURATION_SECONDS,
  dailyQuizPaperSchema,
  dailyQuizSectionTitleSchema,
  isValidCalendarDate,
} from './schema';

export interface DailyQuizPromptSubject {
  title: string;
  count: number;
}

export interface DailyQuizPromptInput {
  paper: string;
  date: string;
  durationSeconds: number;
  subjects: DailyQuizPromptSubject[];
}

export const defaultDailyQuizPromptSubjects: ReadonlyArray<DailyQuizPromptSubject> = [
  { title: 'General Knowledge', count: 15 },
  { title: 'English', count: 15 },
];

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

  if (input.subjects.length < 1) {
    errors.push('Add at least one subject.');
    return errors;
  }
  if (input.subjects.length > DAILY_QUIZ_MAX_SECTIONS) {
    errors.push(`A Daily Quiz can have at most ${DAILY_QUIZ_MAX_SECTIONS} subjects.`);
    return errors;
  }

  const seenTitles = new Set<string>();
  let total = 0;
  input.subjects.forEach((subject, index) => {
    const parsed = dailyQuizSectionTitleSchema.safeParse(subject.title);
    if (!parsed.success) {
      errors.push(
        `Subject ${index + 1}: ${parsed.error.issues[0]?.message ?? 'choose a valid subject name'}.`,
      );
    } else {
      const key = parsed.data.toLowerCase();
      if (seenTitles.has(key)) {
        errors.push(`Subject ${index + 1}: duplicate subject title "${parsed.data}".`);
      }
      seenTitles.add(key);
    }
    if (
      !Number.isInteger(subject.count) ||
      subject.count < 1 ||
      subject.count > DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION
    ) {
      errors.push(
        `Subject ${index + 1}: questions must be a whole number between 1 and ${DAILY_QUIZ_MAX_QUESTIONS_PER_SECTION}.`,
      );
    } else {
      total += subject.count;
    }
  });

  if (total < 1) {
    errors.push('Add at least one question in one subject.');
  } else if (total > DAILY_QUIZ_MAX_TOTAL_QUESTIONS) {
    errors.push(`Total questions cannot exceed ${DAILY_QUIZ_MAX_TOTAL_QUESTIONS}.`);
  }
  return errors;
}

/**
 * Builds a ready-to-paste prompt with the exact structured starter JSON format the
 * Daily Quiz upload endpoint expects. Subjects, counts, and the JSON schema update
 * automatically as the admin adds or removes subjects.
 */
export function buildDailyQuizPrompt(input: DailyQuizPromptInput): string {
  const errors = validateDailyQuizPromptInput(input);
  if (errors.length > 0) throw new Error(errors[0]);

  const paper = dailyQuizPaperSchema.parse(input.paper);
  const subjects = input.subjects.map((subject) => ({
    title: dailyQuizSectionTitleSchema.parse(subject.title),
    count: subject.count,
  }));
  const total = subjects.reduce((sum, subject) => sum + subject.count, 0);
  const minutes = input.durationSeconds / 60;
  const durationLabel = Number.isInteger(minutes) ? String(minutes) : minutes.toFixed(1);

  const subjectSchema = subjects
    .map(
      (subject) =>
        `    {\n      "title": ${JSON.stringify(subject.title)},\n      "questions": [ exactly ${subject.count} question object${subject.count === 1 ? '' : 's'} ]\n    }`,
    )
    .join(',\n');
  const subjectRequirements = subjects
    .map(
      (subject) =>
        `- ${JSON.stringify(subject.title)}: exactly ${subject.count} question${subject.count === 1 ? '' : 's'}.`,
    )
    .join('\n');
  const subjectTitles = subjects.map((subject) => JSON.stringify(subject.title)).join(', ');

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
  "sections": [
${subjectSchema}
  ]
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

SUBJECT REQUIREMENTS
${subjectRequirements}

HARD VALIDATION RULES
1. Return exactly these subjects in this order with these exact "title" values: ${subjectTitles}. Do not add, remove, or rename subjects, and do not add extra keys anywhere in the JSON.
2. Each subject's "questions" array must contain exactly the listed number of question objects. Total questions must be ${total} (maximum allowed is ${DAILY_QUIZ_MAX_TOTAL_QUESTIONS}).
3. Each object inside "sections" must contain only "title" and "questions". Each "questions" array must contain only question objects.
4. Every question must have exactly 4 distinct, non-empty options. "correctOptionIndex" must be an integer 0-3 pointing to the single correct option.
5. Prompts must be unique across the whole paper after ignoring case and extra spaces. NEVER repeat, paraphrase, or reuse questions from PREVIOUSLY ASKED QUESTIONS below.
6. Use only the allowed keys. Every prompt, explanation, topic, and option must be a non-empty string. Keep prompts under 500 characters, explanations under 300 characters, and topics under 80 characters.
7. Do not use markdown, LaTeX delimiters, HTML, or numbering inside option text. Do not write "all of the above" or "none of the above".
8. Every question is worth +1 mark for a correct answer and -0.25 for a wrong answer; unanswered questions score zero. Verify every fact, calculation, and grammar answer before finalising. Only one answer must be defensible under standard exam conventions.
9. Use current affairs only up to your reliable knowledge for ${input.date}; prefer stable, verifiable facts when recent events are uncertain.
10. Return ONLY the JSON object, ready to upload to the Daily Quiz endpoint.

PREVIOUSLY ASKED QUESTIONS (never repeat or closely paraphrase these; leave empty if none):
{{PREVIOUS_QUESTIONS}}`;
}
