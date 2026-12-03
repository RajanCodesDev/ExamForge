import { resultExportSchema, type ResultExport } from '@/domain/resultExport';
import { testDefinitionSchema } from '@/domain/test/schema';

const importHelpDefinition = testDefinitionSchema.parse({
  schemaVersion: '1.0',
  id: 'help-two-question-example',
  version: 1,
  title: 'Two Question Help Example',
  description: 'A small valid import file demonstrating the required fields.',
  category: 'Example',
  subject: 'General Knowledge',
  difficulty: 'easy',
  durationSeconds: 600,
  passingMarks: 3,
  totalMarks: 4,
  negativeMarking: { enabled: false, marks: 0 },
  shuffleQuestions: false,
  shuffleOptions: false,
  scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
  language: 'en',
  tags: ['help', 'example'],
  sections: [
    {
      id: 'general',
      title: 'General Knowledge',
      questions: [
        {
          id: 'help-q1',
          type: 'single_choice',
          prompt: 'Which planet is known as the Red Planet?',
          explanation: 'Mars has an iron-oxide surface.',
          marks: 2,
          difficulty: 'easy',
          tags: ['science'],
          options: [
            { id: 'a', text: 'Venus' },
            { id: 'b', text: 'Mars' },
            { id: 'c', text: 'Jupiter' },
            { id: 'd', text: 'Mercury' },
          ],
          correctOptionId: 'b',
        },
        {
          id: 'help-q2',
          type: 'single_choice',
          prompt: 'Which language is used to style web pages?',
          explanation: 'CSS describes presentation and layout.',
          marks: 2,
          difficulty: 'easy',
          tags: ['web'],
          options: [
            { id: 'a', text: 'CSS' },
            { id: 'b', text: 'SQL' },
            { id: 'c', text: 'Bash' },
            { id: 'd', text: 'CSV' },
          ],
          correctOptionId: 'a',
        },
      ],
    },
  ],
});

export const importHelpExampleJson = `${JSON.stringify(importHelpDefinition, null, 2)}\n`;

/**
 * A complete result export used by the Help page. It is parsed at module load, so an
 * invalid documentation example fails the test suite rather than teaching a bad format.
 */
export const exampleResultExport: ResultExport = resultExportSchema.parse({
  exportSchemaVersion: '1.0',
  exportType: 'examforge-result',
  exportedAt: '2026-12-04T09:30:00.000Z',
  application: { name: 'ExamForge', version: '1.1.0' },
  user: { username: 'shivendra' },
  test: {
    id: 'sample-basic',
    title: 'Quick Start — One Question',
    version: 1,
    subject: 'General',
    totalQuestions: 1,
    maximumMarks: 2,
    durationSeconds: 300,
  },
  attempt: {
    id: 'attempt-example-001',
    status: 'submitted',
    startedAt: '2026-12-04T09:20:00.000Z',
    submittedAt: '2026-12-04T09:22:00.000Z',
    timeTakenSeconds: 120,
    score: 2,
    maximumMarks: 2,
    percentage: 100,
    accuracy: 100,
    correctCount: 1,
    incorrectCount: 0,
    unansweredCount: 0,
  },
  sectionResults: [
    {
      sectionId: 'basics',
      sectionTitle: 'Basics',
      questionCount: 1,
      correctCount: 1,
      incorrectCount: 0,
      unansweredCount: 0,
      marksEarned: 2,
      maximumMarks: 2,
      percentage: 100,
    },
  ],
  questionResults: [
    {
      position: 0,
      questionId: 'basic-q1',
      type: 'single_choice',
      sectionId: 'basics',
      prompt: 'Which planet is known as the Red Planet?',
      options: [
        { id: 'a', text: 'Venus' },
        { id: 'b', text: 'Mars' },
        { id: 'c', text: 'Jupiter' },
      ],
      selectedAnswer: { optionId: 'b' },
      correctAnswer: { optionId: 'b' },
      explanation: 'Iron oxide on the surface gives Mars its reddish appearance.',
      marksAwarded: 2,
      maximumMarks: 2,
      status: 'correct',
      tags: ['science'],
    },
  ],
});

export const exampleResultExportJson = `${JSON.stringify(exampleResultExport, null, 2)}\n`;
