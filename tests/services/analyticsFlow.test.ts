import { beforeAll, describe, expect, it } from 'vitest';
import type { AttemptResultRecord, User } from '@/domain/entities';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import { createDeadlineIso } from '@/domain/timer';
import { createAppServices, type AppServices } from '@/services';
import { correctResponse } from '../helpers/samples';
import { createMemoryDriver } from '../helpers/pglite';

interface CompleteAttemptOptions {
  submittedAt: string;
  startedAt?: string;
  answer: (question: QuestionSnapshot) => unknown | null;
}

async function completeAttempt(
  app: AppServices,
  userId: string,
  testId: string,
  options: CompleteAttemptOptions,
): Promise<AttemptResultRecord> {
  const started = await app.exam.startOrResume(userId, testId);
  const context = await app.exam.getAttempt(userId, started.attemptId);
  const startedAt =
    options.startedAt ?? new Date(Date.parse(options.submittedAt) - 60_000).toISOString();

  await app.rpc.rpc('app_attempt_debug_set_times', {
    p_attempt_id: started.attemptId,
    p_started_at: startedAt,
    p_deadline_at: createDeadlineIso(Date.parse(startedAt), context.attempt.durationSeconds),
  });

  for (const question of context.questions) {
    const answer = options.answer(question);
    if (answer === null) continue;
    await app.exam.saveAnswer({
      userId,
      attemptId: started.attemptId,
      sourceQuestionId: question.id,
      answer,
      isMarked: false,
      isVisited: true,
      currentQuestionIndex: 0,
    });
  }

  return app.exam.submit(userId, started.attemptId, 'manual', Date.parse(options.submittedAt));
}

function algebraDefinition(version: 1 | 2) {
  const advanced = version === 2;
  const marks = advanced ? 10 : 5;
  return {
    schemaVersion: '1.0',
    id: 'analytics-algebra',
    version,
    title: advanced ? 'Algebra Advanced' : 'Algebra Foundations',
    category: 'Practice',
    subject: advanced ? 'Quantitative Aptitude' : 'Mathematics',
    difficulty: 'medium',
    durationSeconds: 600,
    passingMarks: 0,
    sections: [
      {
        id: 'algebra-section',
        title: 'Algebra',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: advanced ? 'Solve 2x = 8' : 'What is 2 + 2?',
            marks,
            tags: ['algebra', 'algebra'],
            options: [
              { id: 'a', text: '4' },
              { id: 'b', text: '5' },
            ],
            correctOptionId: 'a',
          },
          {
            id: 'q2',
            type: 'single_choice',
            prompt: advanced ? 'Solve 3x = 9' : 'What is 3 + 3?',
            marks,
            tags: ['equations'],
            options: [
              { id: 'a', text: '6' },
              { id: 'b', text: '7' },
            ],
            correctOptionId: 'a',
          },
        ],
      },
    ],
  };
}

function motionDefinition() {
  return {
    schemaVersion: '1.0',
    id: 'analytics-motion',
    version: 1,
    title: 'Motion Basics',
    category: 'Practice',
    subject: 'Physics',
    difficulty: 'easy',
    durationSeconds: 600,
    passingMarks: 0,
    sections: [
      {
        id: 'motion-section',
        title: 'Motion',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Which quantity is a vector?',
            marks: 4,
            tags: ['motion'],
            options: [
              { id: 'a', text: 'Velocity' },
              { id: 'b', text: 'Speed' },
            ],
            correctOptionId: 'a',
          },
        ],
      },
    ],
  };
}

function historyDefinition() {
  return {
    schemaVersion: '1.0',
    id: 'analytics-history',
    version: 1,
    title: 'Archived History',
    category: 'Practice',
    subject: 'History',
    difficulty: 'easy',
    durationSeconds: 600,
    passingMarks: 0,
    sections: [
      {
        id: 'history-section',
        title: 'History',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Which year is being tested?',
            marks: 2,
            tags: ['dates'],
            options: [
              { id: 'a', text: '1947' },
              { id: 'b', text: '1950' },
            ],
            correctOptionId: 'a',
          },
        ],
      },
    ],
  };
}

function paginationDefinition() {
  return {
    schemaVersion: '1.0',
    id: 'analytics-pagination',
    version: 1,
    title: 'Pagination Motion',
    category: 'Practice',
    subject: 'Physics',
    difficulty: 'easy',
    durationSeconds: 600,
    passingMarks: 0,
    sections: [
      {
        id: 'pagination-section',
        title: 'Motion',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Pagination question',
            marks: 1,
            tags: ['pagination'],
            options: [
              { id: 'a', text: 'A' },
              { id: 'b', text: 'B' },
            ],
            correctOptionId: 'a',
          },
        ],
      },
    ],
  };
}

function localDate(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

describe('dashboard, analytics, and history over persisted results', () => {
  let services: AppServices;
  let admin: User;
  let student: User;
  let otherStudent: User;
  let algebraTestId: string;
  let motionTestId: string;
  let historyTestId: string;
  let first: AttemptResultRecord;
  let second: AttemptResultRecord;
  let third: AttemptResultRecord;
  let archived: AttemptResultRecord;
  let other: AttemptResultRecord;
  let inProgressAttemptId: string;

  beforeAll(async () => {
    const driver = await createMemoryDriver();
    services = await createAppServices(driver);

    admin = await services.auth.register({
      username: 'analytics.admin',
      email: 'analytics.admin@example.com',
      password: 'StrongPass1!',
      confirmPassword: 'StrongPass1!',
    });
    student = await services.auth.register({
      username: 'analytics.student',
      email: 'analytics.student@example.com',
      password: 'StrongPass2!',
      confirmPassword: 'StrongPass2!',
    });
    otherStudent = await services.auth.register({
      username: 'analytics.other',
      email: 'analytics.other@example.com',
      password: 'StrongPass3!',
      confirmPassword: 'StrongPass3!',
    });

    const algebraOne = await services.testLibrary.import(
      JSON.stringify(algebraDefinition(1)),
      admin.id,
    );
    algebraTestId = algebraOne.testId;
    await services.testLibrary.import(JSON.stringify(algebraDefinition(1)), student.id);

    first = await completeAttempt(services, student.id, algebraTestId, {
      submittedAt: '2026-06-01T10:00:00.000Z',
      answer: (question) =>
        question.id === 'q1' ? correctResponse(question) : { optionId: 'b' },
    });

    const algebraTwo = await services.testLibrary.import(
      JSON.stringify(algebraDefinition(2)),
      admin.id,
    );
    expect(algebraTwo.testId).toBe(algebraTestId);

    second = await completeAttempt(services, student.id, algebraTestId, {
      submittedAt: '2026-06-02T10:00:00.000Z',
      startedAt: '2026-06-02T09:58:00.000Z',
      answer: (question) => correctResponse(question),
    });

    const motion = await services.testLibrary.import(
      JSON.stringify(motionDefinition()),
      admin.id,
    );
    motionTestId = motion.testId;
    await services.testLibrary.import(JSON.stringify(motionDefinition()), student.id);

    third = await completeAttempt(services, student.id, motionTestId, {
      submittedAt: '2026-06-03T10:00:00.000Z',
      startedAt: '2026-06-03T09:59:30.000Z',
      answer: () => null,
    });

    const history = await services.testLibrary.import(
      JSON.stringify(historyDefinition()),
      admin.id,
    );
    historyTestId = history.testId;
    await services.testLibrary.import(JSON.stringify(historyDefinition()), student.id);

    archived = await completeAttempt(services, student.id, historyTestId, {
      submittedAt: '2026-06-04T10:00:00.000Z',
      startedAt: '2026-06-04T09:59:50.000Z',
      answer: (question) => correctResponse(question),
    });
    await services.testLibrary.setArchived(admin.id, historyTestId, true);

    other = await completeAttempt(services, otherStudent.id, algebraTestId, {
      submittedAt: '2026-06-05T10:00:00.000Z',
      answer: (question) => correctResponse(question),
    });

    const resumed = await services.exam.startOrResume(student.id, motionTestId);
    inProgressAttemptId = resumed.attemptId;
    await services.rpc.rpc('app_attempt_debug_set_times', {
      p_attempt_id: resumed.attemptId,
      p_started_at: '2026-06-06T09:00:00.000Z',
      p_deadline_at: '2026-06-06T09:10:00.000Z',
    });
  });

  it('builds dashboard metrics, recent attempts, resume points, and subject performance', async () => {
    const dashboard = await services.analytics.dashboard(student.id);

    expect(dashboard).toMatchObject({
      testCount: 2,
      completedTestCount: 3,
      attemptCount: 5,
      completedCount: 4,
      averagePercentage: 62.5,
      weightedPercentage: 75,
      highestPercentage: 100,
      accuracy: 80,
      averageAttemptAccuracy: 62.5,
    });
    expect(dashboard.resumeAttempts.map((item) => item.attempt.id)).toEqual([
      inProgressAttemptId,
    ]);
    expect(dashboard.recentAttempts.map((item) => item.testTitle)).toEqual([
      'Archived History',
      'Motion Basics',
      'Algebra Advanced',
      'Algebra Foundations',
    ]);
    expect(dashboard.scoreTrend.map((point) => point.testTitle)).toEqual([
      'Algebra Foundations',
      'Algebra Advanced',
      'Motion Basics',
      'Archived History',
    ]);
    expect(dashboard.subjectPerformance.map((subject) => subject.subject).sort()).toEqual([
      'History',
      'Mathematics',
      'Physics',
      'Quantitative Aptitude',
    ]);
    expect(dashboard.weakTopics.map((topic) => topic.topic)).toEqual([
      'equations',
      'algebra',
      'dates',
    ]);
    expect(dashboard.weakTopics[0]).toMatchObject({
      topic: 'equations',
      correct: 1,
      incorrect: 1,
      accuracy: 50,
    });
    expect(dashboard.weakTopics.find((topic) => topic.topic === 'algebra')).toMatchObject({
      total: 2,
      correct: 2,
      accuracy: 100,
    });
    // Motion was left entirely unanswered, so it has no accuracy to rank.
    expect(dashboard.weakTopics.map((topic) => topic.topic)).not.toContain('motion');
  });

  it('distinguishes attempt, weighted, and answer metrics and exposes every required aggregate', async () => {
    const analytics = await services.analytics.analytics(student.id);

    expect(analytics).toMatchObject({
      attemptCount: 4,
      averagePercentage: 62.5,
      weightedPercentage: 75,
      highestPercentage: 100,
      lowestPercentage: 0,
      accuracy: 80,
      averageAttemptAccuracy: 62.5,
      totals: { correct: 4, incorrect: 1, unanswered: 1 },
      totalTimeSeconds: 220,
    });
    expect(analytics.progress).toMatchObject({
      firstPercentage: 50,
      previousPercentage: 0,
      latestPercentage: 100,
      latestDelta: 100,
      overallDelta: 50,
      direction: 'improved',
    });
    expect(analytics.scoreDistribution.map((bucket) => bucket.count)).toEqual([1, 1, 0, 2]);
    expect(analytics.weakTopics.map((topic) => topic.topic)).toEqual([
      'equations',
      'algebra',
      'dates',
    ]);
    expect(
      analytics.timePerTest.map((test) => [test.testTitle, test.averageTimeSeconds]),
    ).toEqual([
      ['Algebra Advanced', 90],
      ['Motion Basics', 30],
      ['Archived History', 10],
    ]);
    expect(analytics.attempts.map((point) => point.testVersion)).toEqual([1, 2, 1, 1]);

    const trends = analytics.scoreTrend;
    expect(trends.map((point) => point.testTitle)).toEqual([
      'Algebra Foundations',
      'Algebra Advanced',
      'Motion Basics',
      'Archived History',
    ]);
    expect(trends.map((point) => point.deltaPercentage)).toEqual([null, 50, -100, 100]);
    expect(analytics.accuracyTrend).toEqual(trends);
  });

  it('filters by test without losing version snapshots', async () => {
    const filtered = await services.analytics.analytics(student.id, {
      testId: algebraTestId,
    });

    expect(filtered).toMatchObject({
      attemptCount: 2,
      averagePercentage: 75,
      weightedPercentage: 83.33,
      accuracy: 75,
      averageAttemptAccuracy: 75,
      totals: { correct: 3, incorrect: 1, unanswered: 0 },
      totalTimeSeconds: 180,
    });
    expect(filtered.attempts.map((point) => [point.testTitle, point.testVersion])).toEqual([
      ['Algebra Foundations', 1],
      ['Algebra Advanced', 2],
    ]);
    expect(filtered.subjectPerformance.map((subject) => subject.subject)).toEqual([
      'Quantitative Aptitude',
      'Mathematics',
    ]);
    expect(filtered.timePerTest).toEqual([
      {
        testId: algebraTestId,
        testTitle: 'Algebra Advanced',
        attempts: 2,
        totalTimeSeconds: 180,
        averageTimeSeconds: 90,
      },
    ]);
    expect(filtered.progress).toMatchObject({
      latestPercentage: 100,
      previousPercentage: 50,
      latestDelta: 50,
      overallDelta: 50,
    });
  });

  it('treats date filters as inclusive local calendar days', async () => {
    const singleDay = await services.analytics.analytics(student.id, {
      from: localDate(second.createdAt),
      to: localDate(second.createdAt),
    });
    expect(singleDay.attempts.map((point) => point.attemptId)).toEqual([second.attemptId]);

    const range = await services.analytics.analytics(student.id, {
      from: localDate(second.createdAt),
      to: localDate(third.createdAt),
    });
    expect(range.attempts.map((point) => point.attemptId)).toEqual([
      second.attemptId,
      third.attemptId,
    ]);

    const invalid = await services.analytics.analytics(student.id, { from: 'not-a-date' });
    expect(invalid.attemptCount).toBe(4);
  });

  it('isolates every dashboard and analytics query by user', async () => {
    const otherDashboard = await services.analytics.dashboard(otherStudent.id);
    expect(otherDashboard).toMatchObject({
      completedTestCount: 1,
      attemptCount: 1,
      completedCount: 1,
      averagePercentage: 100,
      weightedPercentage: 100,
      accuracy: 100,
      highestPercentage: 100,
    });

    const otherAnalytics = await services.analytics.analytics(otherStudent.id);
    expect(otherAnalytics.attempts.map((point) => point.attemptId)).toEqual([other.attemptId]);
    expect(otherAnalytics.attemptCount).toBe(1);

    const studentAnalytics = await services.analytics.analytics(student.id);
    expect(studentAnalytics.attempts.map((point) => point.attemptId)).not.toContain(
      other.attemptId,
    );
  });

  it('keeps history ordered, version-aware, and readable after archiving', async () => {
    const history = await services.exam.history(student.id);
    expect(history.map((item) => item.attemptId)).toEqual([
      inProgressAttemptId,
      archived.attemptId,
      third.attemptId,
      second.attemptId,
      first.attemptId,
    ]);
    expect(history.find((item) => item.attemptId === first.attemptId)).toMatchObject({
      testTitle: 'Algebra Foundations',
      subject: 'Mathematics',
      testVersion: 1,
      status: 'submitted',
      percentage: 50,
    });
    expect(history.find((item) => item.attemptId === second.attemptId)).toMatchObject({
      testTitle: 'Algebra Advanced',
      subject: 'Quantitative Aptitude',
      testVersion: 2,
      status: 'submitted',
      percentage: 100,
    });
    expect(history.find((item) => item.attemptId === archived.attemptId)).toMatchObject({
      testTitle: 'Archived History',
      subject: 'History',
      testVersion: 1,
      percentage: 100,
    });
    expect(history.map((item) => item.attemptId)).not.toContain(other.attemptId);

    const reopened = await services.exam.getResult(student.id, archived.attemptId);
    expect(reopened.id).toBe(archived.id);
    const context = await services.exam.getAttempt(student.id, archived.attemptId);
    expect(context.test.archivedAt).not.toBeNull();
    expect(context.test.title).toBe('Archived History');
  });

  it('pages and searches history on the database instead of loading everything', async () => {
    const firstPage = await services.exam.historyPage(student.id, { limit: 2 });
    expect(firstPage).toMatchObject({ total: 5, limit: 2, offset: 0 });
    expect(firstPage.items.map((item) => item.attemptId)).toEqual([
      inProgressAttemptId,
      archived.attemptId,
    ]);

    const secondPage = await services.exam.historyPage(student.id, { limit: 2, offset: 2 });
    expect(secondPage.items.map((item) => item.attemptId)).toEqual([
      third.attemptId,
      second.attemptId,
    ]);

    const lastPage = await services.exam.historyPage(student.id, { limit: 2, offset: 4 });
    expect(lastPage.items.map((item) => item.attemptId)).toEqual([first.attemptId]);

    const algebra = await services.exam.historyPage(student.id, { search: 'algebra' });
    expect(algebra.total).toBe(2);
    expect(algebra.items.map((item) => item.attemptId)).toEqual([
      second.attemptId,
      first.attemptId,
    ]);

    const subject = await services.exam.historyPage(student.id, { search: 'quantitative' });
    expect(subject.items.map((item) => item.attemptId)).toEqual([second.attemptId]);

    const inProgress = await services.exam.historyPage(student.id, { status: 'in_progress' });
    expect(inProgress.items.map((item) => item.attemptId)).toEqual([inProgressAttemptId]);

    const submitted = await services.exam.historyPage(student.id, { status: 'submitted' });
    expect(submitted.total).toBe(4);

    const none = await services.exam.historyPage(student.id, { search: 'no such test' });
    expect(none).toMatchObject({ total: 0, items: [] });
  });
});

describe('history pagination with a larger result set', () => {
  let services: AppServices;
  let admin: User;
  let student: User;
  let testId: string;

  beforeAll(async () => {
    const driver = await createMemoryDriver();
    services = await createAppServices(driver);
    admin = await services.auth.register({
      username: 'pagination.admin',
      email: 'pagination.admin@example.com',
      password: 'StrongPass1!',
      confirmPassword: 'StrongPass1!',
    });
    student = await services.auth.register({
      username: 'pagination.student',
      email: 'pagination.student@example.com',
      password: 'StrongPass2!',
      confirmPassword: 'StrongPass2!',
    });
    const imported = await services.testLibrary.import(
      JSON.stringify(paginationDefinition()),
      admin.id,
    );
    testId = imported.testId;

    for (let index = 0; index < 27; index += 1) {
      const submittedAt = new Date(
        Date.parse('2026-07-01T08:01:00.000Z') + index * 60_000,
      ).toISOString();
      await completeAttempt(services, student.id, testId, {
        submittedAt,
        // Deliberately tie every start time so ordering falls back to the attempt id.
        startedAt: '2026-07-01T08:00:00.000Z',
        answer: () => null,
      });
    }
  });

  it('returns stable, indexed pages with a total count', async () => {
    const history = await services.exam.history(student.id);
    const expected = history.map((item) => ({ id: item.attemptId }));

    const firstPage = await services.exam.historyPage(student.id, { limit: 10 });
    expect(firstPage).toMatchObject({ total: 27, limit: 10, offset: 0 });
    expect(firstPage.items.map((item) => item.attemptId)).toEqual(
      expected.slice(0, 10).map((row) => row.id),
    );

    const middlePage = await services.exam.historyPage(student.id, { limit: 10, offset: 10 });
    expect(middlePage.items.map((item) => item.attemptId)).toEqual(
      expected.slice(10, 20).map((row) => row.id),
    );

    const lastPage = await services.exam.historyPage(student.id, { limit: 10, offset: 20 });
    expect(lastPage.items).toHaveLength(7);
    expect(lastPage.items.map((item) => item.attemptId)).toEqual(
      expected.slice(20).map((row) => row.id),
    );

    const search = await services.exam.historyPage(student.id, { search: 'pagination' });
    expect(search.total).toBe(27);
    const status = await services.exam.historyPage(student.id, { status: 'submitted' });
    expect(status.total).toBe(27);
    const none = await services.exam.historyPage(student.id, { status: 'in_progress' });
    expect(none.total).toBe(0);
  });
});
