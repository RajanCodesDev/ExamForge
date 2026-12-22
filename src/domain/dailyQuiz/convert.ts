import {
  DAILY_QUIZ_DEFAULT_DURATION_SECONDS,
  DAILY_QUIZ_MARKS_PER_QUESTION,
  DAILY_QUIZ_NEGATIVE_MARKS,
  type DailyQuizPayload,
  type DailyQuizQuestion,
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

/**
 * Converts a validated daily quiz payload into the app's normal test definition so the
 * existing immutable versions, exam engine, scoring, and review screens work unchanged.
 * Every question is a single-choice MCQ worth +1 with a 0.25 wrong-answer penalty.
 */
export function dailyQuizToTestDefinition(
  payload: DailyQuizPayload,
  options: { version?: number } = {},
): TestDefinition {
  const version = Math.max(1, Math.floor(options.version ?? 1));
  const title = payload.title?.trim() || `${payload.paper} Daily Quiz - ${payload.date}`;
  const gkQuestions = payload.gk.map((question, index) =>
    toQuestion(question, `gk-${String(index + 1).padStart(2, '0')}`, 'General Knowledge'),
  );
  const englishQuestions = payload.english.map((question, index) =>
    toQuestion(question, `eng-${String(index + 1).padStart(2, '0')}`, 'English'),
  );

  const definition: TestDefinition = {
    schemaVersion: '1.0',
    id: `daily-quiz-${payload.date}-asrb-${payload.paper === 'ASRB Mains' ? 'mains' : 'prelims'}`,
    version,
    title,
    description: `15 General Knowledge + 15 English questions. +1 mark per correct answer, -0.25 for each incorrect answer.`,
    category: 'Daily Quiz',
    subject: 'Daily Quiz',
    difficulty: 'medium',
    durationSeconds: payload.durationSeconds ?? DAILY_QUIZ_DEFAULT_DURATION_SECONDS,
    passingMarks: 0,
    totalMarks: 30,
    negativeMarking: { enabled: true, marks: DAILY_QUIZ_NEGATIVE_MARKS },
    shuffleQuestions: false,
    shuffleOptions: false,
    scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
    language: 'en',
    tags: ['daily-quiz', payload.paper, payload.date],
    instructions:
      'This daily quiz has 30 single-choice questions: 15 General Knowledge and 15 English. Each correct answer awards 1 mark and each incorrect answer deducts 0.25 marks. Unanswered questions score zero.',
    sections: [
      {
        id: 'general-knowledge',
        title: 'General Knowledge',
        description: '15 ASRB-focused General Knowledge questions.',
        questions: gkQuestions,
      },
      {
        id: 'english',
        title: 'English',
        description: '15 ASRB-focused General English questions.',
        questions: englishQuestions,
      },
    ],
  };

  return testDefinitionSchema.parse(definition);
}
