import { resultExportSchema, type ResultExport } from '@/domain/resultExport';

/**
 * A complete result export used by the Help page. It is parsed at module load, so an
 * invalid documentation example fails the test suite rather than teaching a bad format.
 */
export const exampleResultExport: ResultExport = resultExportSchema.parse({
  format: 'examforge-result',
  formatVersion: 1,
  exportedAt: '2026-12-04T09:30:00.000Z',
  appVersion: '1.1.0',
  profile: { username: 'shivendra', profileCode: 'P-1A2B3C4D' },
  test: {
    id: 'sample-basic',
    title: 'Quick Start — One Question',
    subject: 'General',
    category: 'Sample',
    difficulty: 'easy',
    version: 1,
    contentHash: 'b5d4045c3f466fa91fe2cc6abe79232a1a57cdf104f7a26e716e0a1e2789df78',
    durationSeconds: 300,
    passingMarks: 0,
    totalMarks: 2,
  },
  attempt: {
    startedAt: '2026-12-04T09:20:00.000Z',
    submittedAt: '2026-12-04T09:22:00.000Z',
    submittedVia: 'manual',
    durationSeconds: 300,
    timeTakenSeconds: 120,
  },
  result: {
    totalScore: 2,
    maxScore: 2,
    percentage: 100,
    passed: true,
    correctCount: 1,
    incorrectCount: 0,
    unansweredCount: 0,
    accuracy: 100,
  },
  sections: [
    {
      sectionId: 'basics',
      title: 'Basics',
      total: 1,
      correct: 1,
      incorrect: 0,
      unanswered: 0,
      score: 2,
      maxScore: 2,
    },
  ],
  topics: [
    {
      topic: 'science',
      total: 1,
      correct: 1,
      incorrect: 0,
      unanswered: 0,
      score: 2,
      maxScore: 2,
    },
  ],
  questions: [
    {
      position: 0,
      questionId: 'basic-q1',
      type: 'single_choice',
      sectionId: 'basics',
      sectionTitle: 'Basics',
      tags: ['science'],
      prompt: 'Which planet is known as the Red Planet?',
      maxMarks: 2,
      status: 'correct',
      marksAwarded: 2,
      isPartial: false,
      selectedAnswer: { optionId: 'b' },
      correctAnswer: { optionId: 'b' },
      explanation: 'Iron oxide on the surface gives Mars its reddish appearance.',
    },
  ],
});

export const exampleResultExportJson = `${JSON.stringify(exampleResultExport, null, 2)}\n`;
