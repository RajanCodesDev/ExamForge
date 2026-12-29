import {
  DAILY_QUIZ_DEFAULT_DURATION_SECONDS,
  DAILY_QUIZ_MARKS_PER_QUESTION,
  DAILY_QUIZ_NEGATIVE_MARKS,
  dailyQuizSourceId,
  paperSlug,
  type DailyQuizPayload,
  type DailyQuizQuestion,
  type DailyQuizSectionKey,
} from './schema';
import {
  testDefinitionSchema,
  type SingleChoiceQuestion,
  type TestDefinition,
} from '@/domain/test/schema';

const OPTION_IDS = ['a', 'b', 'c', 'd'] as const;

function toQuestion(
  question: DailyQuizQuestion,
  id: string,
  fallbackTopic: string,
): SingleChoiceQuestion {
  const correctOptionId = OPTION_IDS[question.correctOptionIndex];
  if (!correctOptionId) {
    throw new Error('Daily quiz question has an invalid correct option index');
  }
  const topic = question.topic?.trim() || fallbackTopic;
  return {
    id,
    type: 'single_choice',
    prompt: question.prompt,
    ...(question.explanation ? { explanation: question.explanation } : {}),
    marks: DAILY_QUIZ_MARKS_PER_QUESTION,
    negativeMarks: DAILY_QUIZ_NEGATIVE_MARKS,
    difficulty: question.difficulty ?? 'medium',
    tags: [topic],
    options: question.options.map((text, index) => ({
      id: OPTION_IDS[index] ?? `option-${index}`,
      text,
    })),
    correctOptionId,
  };
}

const SECTION_META: ReadonlyArray<{
  key: DailyQuizSectionKey;
  id: string;
  title: string;
  idPrefix: string;
  description: (count: number) => string;
}> = [
  {
    key: 'gk',
    id: 'general-knowledge',
    title: 'General Knowledge',
    idPrefix: 'gk',
    description: (count) => `${count} General Knowledge questions.`,
  },
  {
    key: 'english',
    id: 'english',
    title: 'English',
    idPrefix: 'eng',
    description: (count) => `${count} English questions.`,
  },
  {
    key: 'generalAgriculture',
    id: 'general-agriculture',
    title: 'General Agriculture',
    idPrefix: 'ga',
    description: (count) => `${count} General Agriculture questions.`,
  },
  {
    key: 'quantitativeAptitude',
    id: 'quantitative-aptitude',
    title: 'Quantitative Aptitude',
    idPrefix: 'qa',
    description: (count) => `${count} Quantitative Aptitude questions.`,
  },
];

interface ResolvedDailyQuizSection {
  id: string;
  title: string;
  description: string;
  idPrefix: string;
  questions: DailyQuizQuestion[];
}

function resolveSections(payload: DailyQuizPayload): ResolvedDailyQuizSection[] {
  if (payload.sections && payload.sections.length > 0) {
    const usedIds = new Set<string>();
    return payload.sections.map((section, sectionIndex) => {
      const baseId = paperSlug(section.title);
      let id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(id);
      return {
        id,
        title: section.title,
        description: `${section.questions.length} ${section.title} question${section.questions.length === 1 ? '' : 's'}.`,
        idPrefix: `s${sectionIndex + 1}`,
        questions: section.questions,
      };
    });
  }

  return SECTION_META.flatMap((meta) => {
    const questions = payload[meta.key];
    if (!questions || questions.length === 0) return [];
    return [
      {
        id: meta.id,
        title: meta.title,
        description: meta.description(questions.length),
        idPrefix: meta.idPrefix,
        questions,
      },
    ];
  });
}

/**
 * Converts a validated daily quiz payload into the app's normal test definition so the
 * existing immutable versions, exam engine, scoring, and review screens work unchanged.
 * Supports legacy flat sections and the structured `sections` array with any number of
 * custom subjects and variable question counts. Every question is a single-choice MCQ
 * worth +1 with a 0.25 wrong-answer penalty.
 */
export function dailyQuizToTestDefinition(
  payload: DailyQuizPayload,
  options: { version?: number } = {},
): TestDefinition {
  const version = Math.max(1, Math.floor(options.version ?? 1));
  const title = payload.title?.trim() || `${payload.paper} Daily Quiz - ${payload.date}`;

  const sections = resolveSections(payload).map((section) => ({
    id: section.id,
    title: section.title,
    description: section.description,
    questions: section.questions.map((question, index) =>
      toQuestion(
        question,
        `${section.idPrefix}-${String(index + 1).padStart(2, '0')}`,
        section.title,
      ),
    ),
  }));
  const totalQuestions = sections.reduce((sum, section) => sum + section.questions.length, 0);
  const totalMarks = totalQuestions * DAILY_QUIZ_MARKS_PER_QUESTION;
  const sectionSummary = sections.map((section) => `${section.questions.length} ${section.title}`);

  const definition: TestDefinition = {
    schemaVersion: '1.0',
    id: dailyQuizSourceId(payload.date, payload.paper),
    version,
    title,
    description: `${sectionSummary.join(' + ')} questions. +1 mark per correct answer, -0.25 for each incorrect answer.`,
    category: 'Daily Quiz',
    subject: 'Daily Quiz',
    difficulty: 'medium',
    durationSeconds: payload.durationSeconds ?? DAILY_QUIZ_DEFAULT_DURATION_SECONDS,
    passingMarks: 0,
    totalMarks,
    negativeMarking: { enabled: true, marks: DAILY_QUIZ_NEGATIVE_MARKS },
    shuffleQuestions: false,
    shuffleOptions: false,
    scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
    language: 'en',
    tags: ['daily-quiz', payload.paper, payload.date],
    instructions: `This daily quiz has ${totalQuestions} single-choice questions: ${sectionSummary.join(', ')}. Each correct answer awards 1 mark and each incorrect answer deducts 0.25 marks. Unanswered questions score zero.`,
    sections,
  };

  return testDefinitionSchema.parse(definition);
}
