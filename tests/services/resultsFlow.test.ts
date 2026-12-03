import { beforeAll, describe, expect, it } from 'vitest';
import { SqliteAttemptRepository } from '@/data/repositories/attemptRepository';
import type { WebSqliteDriver } from '@/data/sqlite/webDriver';
import type { User } from '@/domain/entities';
import { AlreadySubmittedError } from '@/domain/errors';
import { testDefinitionSchema } from '@/domain/test/schema';
import { resultExportSchema } from '@/domain/resultExport';
import { createAppServices, type AppServices } from '@/services';
import { correctResponse, readSample, readSampleText } from '../helpers/samples';
import { createMemoryDriver } from '../helpers/sqlite';

let driver: WebSqliteDriver;
let services: AppServices;
let admin: User;
let student: User;
let otherStudent: User;

beforeAll(async () => {
  driver = await createMemoryDriver();
  services = await createAppServices(driver);

  admin = await services.auth.register({
    username: 'results.admin',
    email: 'results.admin@example.com',
    password: 'StrongPass1!',
    confirmPassword: 'StrongPass1!',
  });
  student = await services.auth.register({
    username: 'results.student',
    email: 'results.student@example.com',
    password: 'StrongPass2!',
    confirmPassword: 'StrongPass2!',
  });
  otherStudent = await services.auth.register({
    username: 'results.other',
    email: 'results.other@example.com',
    password: 'StrongPass3!',
    confirmPassword: 'StrongPass3!',
  });
});

function optionList(...ids: string[]) {
  return ids.map((id) => ({ id, text: id.toUpperCase() }));
}

function itemList(...ids: string[]) {
  return ids.map((id) => ({ id, text: id.toUpperCase() }));
}

function singleQuestionDefinition(id: string) {
  return {
    schemaVersion: '1.0',
    id,
    version: 1,
    title: `Test ${id}`,
    category: 'Practice',
    subject: 'Mixed',
    difficulty: 'easy',
    durationSeconds: 600,
    passingMarks: 0,
    sections: [
      {
        id: 's1',
        title: 'Section',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Pick A',
            marks: 4,
            options: optionList('a', 'b'),
            correctOptionId: 'a',
          },
        ],
      },
    ],
  };
}

function mixedDefinition() {
  return {
    schemaVersion: '1.0',
    id: 'phase4-mixed',
    version: 1,
    title: 'Phase 4 mixed scoring',
    category: 'Practice',
    subject: 'Mixed',
    difficulty: 'medium',
    durationSeconds: 600,
    passingMarks: 10,
    negativeMarking: { enabled: true, marks: 1 },
    scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
    sections: [
      {
        id: 'fundamentals',
        title: 'Fundamentals',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Pick A',
            marks: 4,
            tags: ['alpha'],
            options: optionList('a', 'b'),
            correctOptionId: 'a',
          },
          {
            id: 'q2',
            type: 'multiple_choice',
            prompt: 'Pick A and B',
            marks: 4,
            tags: ['alpha', 'beta'],
            options: optionList('a', 'b', 'c'),
            correctOptionIds: ['a', 'b'],
          },
          {
            id: 'q3',
            type: 'true_false',
            prompt: 'True or false',
            marks: 2,
            tags: ['beta'],
            correctAnswer: true,
          },
        ],
      },
      {
        id: 'advanced',
        title: 'Advanced',
        questions: [
          {
            id: 'q4',
            type: 'assertion_reason',
            prompt: 'Choose the best option',
            assertion: 'Assertion',
            reason: 'Reason',
            marks: 4,
            tags: ['gamma'],
            options: optionList('a', 'b'),
            correctOptionId: 'a',
          },
          {
            id: 'q5',
            type: 'match_the_following',
            prompt: 'Match the pairs',
            marks: 4,
            tags: ['delta'],
            leftItems: itemList('l1', 'l2'),
            rightItems: itemList('r1', 'r2'),
            correctPairs: [
              { leftId: 'l1', rightId: 'r1' },
              { leftId: 'l2', rightId: 'r2' },
            ],
          },
          {
            id: 'q6',
            type: 'ordering',
            prompt: 'Order these',
            marks: 4,
            tags: ['delta'],
            items: itemList('a', 'b', 'c'),
            correctOrder: ['a', 'b', 'c'],
          },
        ],
      },
    ],
  };
}

async function importDefinition(definition: unknown): Promise<string> {
  const imported = await services.testLibrary.import(JSON.stringify(definition), admin.id);
  return imported.testId;
}

async function saveResponse(
  attemptId: string,
  sourceQuestionId: string,
  answer: unknown,
  isMarked = false,
): Promise<void> {
  await services.exam.saveAnswer({
    userId: student.id,
    attemptId,
    sourceQuestionId,
    answer,
    isMarked,
    isVisited: true,
    currentQuestionIndex: 0,
  });
}

describe('result persistence and immutability', () => {
  it('scores a mixed attempt and stores one immutable result', async () => {
    const testId = await importDefinition(mixedDefinition());
    const started = await services.exam.startOrResume(student.id, testId);
    const opened = await services.exam.getAttempt(student.id, started.attemptId);
    expect(opened.questions.map((question) => question.type)).toEqual([
      'single_choice',
      'multiple_choice',
      'true_false',
      'assertion_reason',
      'match_the_following',
      'ordering',
    ]);

    await saveResponse(started.attemptId, 'q1', { optionId: 'a' });
    await saveResponse(started.attemptId, 'q2', { optionIds: ['a'] }, true);
    await saveResponse(started.attemptId, 'q3', { value: false });
    await saveResponse(started.attemptId, 'q5', { pairs: { l1: 'r1' } });
    await saveResponse(started.attemptId, 'q6', { order: ['a', 'b', 'c'] });
    // q4 is deliberately left unanswered.

    const submittedAt = Date.parse(opened.attempt.startedAt) + 90_000;
    const result = await services.exam.submit(
      student.id,
      started.attemptId,
      'manual',
      submittedAt,
    );

    expect(result).toMatchObject({
      totalScore: 5,
      maxScore: 22,
      percentage: 22.73,
      correctCount: 2,
      incorrectCount: 3,
      unansweredCount: 1,
      accuracy: 40,
      timeTakenSeconds: 90,
    });
    expect(result.questionResults.map((question) => question.questionId)).toEqual([
      'q1',
      'q2',
      'q3',
      'q4',
      'q5',
      'q6',
    ]);
    expect(result.questionResults.map((question) => question.marksAwarded)).toEqual([
      4, -1, -1, 0, -1, 4,
    ]);
    expect(result.questionResults.find((question) => question.questionId === 'q2')).toMatchObject({
      status: 'incorrect',
      selectedAnswer: { optionIds: ['a'] },
    });
    expect(result.questionResults.find((question) => question.questionId === 'q4')).toMatchObject({
      status: 'unanswered',
      selectedAnswer: null,
    });

    expect(result.sectionStats.find((section) => section.sectionId === 'fundamentals')).toEqual({
      sectionId: 'fundamentals',
      title: 'Fundamentals',
      total: 3,
      correct: 1,
      incorrect: 2,
      unanswered: 0,
      score: 2,
      maxScore: 10,
    });
    expect(result.sectionStats.find((section) => section.sectionId === 'advanced')).toEqual({
      sectionId: 'advanced',
      title: 'Advanced',
      total: 3,
      correct: 1,
      incorrect: 1,
      unanswered: 1,
      score: 3,
      maxScore: 12,
    });
    expect(result.topicStats.find((topic) => topic.topic === 'alpha')).toMatchObject({
      total: 2,
      correct: 1,
      incorrect: 1,
      score: 3,
      maxScore: 8,
    });
    expect(result.topicStats.find((topic) => topic.topic === 'beta')).toMatchObject({
      total: 2,
      correct: 0,
      incorrect: 2,
      score: -2,
      maxScore: 6,
    });
    expect(result.topicStats.find((topic) => topic.topic === 'gamma')).toMatchObject({
      total: 1,
      unanswered: 1,
      score: 0,
      maxScore: 4,
    });
    expect(result.topicStats.find((topic) => topic.topic === 'delta')).toMatchObject({
      total: 2,
      correct: 1,
      incorrect: 1,
      score: 3,
      maxScore: 8,
    });

    const reread = await services.exam.getResult(student.id, started.attemptId);
    expect(reread).toEqual(result);

    const reopened = await services.exam.getAttempt(student.id, started.attemptId);
    expect(reopened.attempt.status).toBe('submitted');
    expect(reopened.attempt.submittedVia).toBe('manual');
    expect(reopened.questions.map((question) => question.prompt)).toContain('Pick A');

    await expect(
      driver.execute('UPDATE attempt_results SET total_score = 0 WHERE attempt_id = ?', [
        started.attemptId,
      ]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      driver.execute('DELETE FROM attempt_results WHERE attempt_id = ?', [started.attemptId]),
    ).rejects.toThrow(/cannot be deleted|immutable/i);
    await expect(
      driver.execute('UPDATE test_attempts SET submitted_via = ? WHERE id = ?', [
        'timer',
        started.attemptId,
      ]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      driver.execute('UPDATE attempt_answers SET is_marked = 0 WHERE attempt_id = ?', [
        started.attemptId,
      ]),
    ).rejects.toThrow(/immutable/i);

    await expect(
      services.exam.getResult(otherStudent.id, started.attemptId),
    ).rejects.toThrow(/could not be found/i);
    await expect(
      services.exam.getAttempt(otherStudent.id, started.attemptId),
    ).rejects.toThrow(/could not be found/i);
  });

  it('guards the repository against a duplicate submission after the service path', async () => {
    const testId = await importDefinition(singleQuestionDefinition('duplicate-submission'));
    const started = await services.exam.startOrResume(student.id, testId);
    const opened = await services.exam.getAttempt(student.id, started.attemptId);
    const question = opened.questions[0];
    expect(question).toBeDefined();
    if (!question) return;

    await saveResponse(started.attemptId, question.id, correctResponse(question));
    const submittedAt = Date.parse(opened.attempt.startedAt) + 30_000;
    const result = await services.exam.submit(
      student.id,
      started.attemptId,
      'manual',
      submittedAt,
    );
    expect(result.totalScore).toBe(4);
    expect(result.timeTakenSeconds).toBe(30);

    const repository = new SqliteAttemptRepository(driver);
    await expect(
      repository.submit(started.attemptId, student.id, {
        result: { ...result, id: 'duplicate-result', totalScore: 0, percentage: 0 },
        submittedAt: new Date().toISOString(),
        submittedVia: 'timer',
        timeTakenSeconds: 1,
      }),
    ).rejects.toBeInstanceOf(AlreadySubmittedError);

    const repeated = await services.exam.submit(student.id, started.attemptId, 'timer');
    expect(repeated.id).toBe(result.id);

    const rows = await driver.select<{
      submittedVia: string | null;
      timeTakenSeconds: number | null;
      totalScore: number;
      resultCount: number;
    }>(
      `SELECT a.submitted_via AS submittedVia, a.time_taken_seconds AS timeTakenSeconds,
              r.total_score AS totalScore,
              (SELECT COUNT(*) FROM attempt_results x WHERE x.attempt_id = a.id) AS resultCount
       FROM test_attempts a
       JOIN attempt_results r ON r.attempt_id = a.id
       WHERE a.id = ?`,
      [started.attemptId],
    );
    expect(rows[0]).toEqual({
      submittedVia: 'manual',
      timeTakenSeconds: 30,
      totalScore: 4,
      resultCount: 1,
    });
  });

  it('refuses to submit an abandoned attempt', async () => {
    const testId = await importDefinition(singleQuestionDefinition('abandoned-submission'));
    const started = await services.exam.startOrResume(student.id, testId);

    await driver.execute(`UPDATE test_attempts SET status = 'abandoned' WHERE id = ?`, [
      started.attemptId,
    ]);

    await expect(
      services.exam.submit(student.id, started.attemptId, 'manual'),
    ).rejects.toMatchObject({ code: 'attempt_abandoned' });

    const rows = await driver.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM attempt_results WHERE attempt_id = ?',
      [started.attemptId],
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('keeps the old snapshot and result after a newer test version is imported', async () => {
    const imported = await services.testLibrary.import(readSampleText('general'), admin.id);
    const testId = imported.testId;
    const started = await services.exam.startOrResume(student.id, testId);
    const opened = await services.exam.getAttempt(student.id, started.attemptId);
    for (const answer of opened.answers) {
      await saveResponse(started.attemptId, answer.questionSnapshot.id, correctResponse(answer.questionSnapshot));
    }
    const submittedAt = Date.parse(opened.attempt.startedAt) + 120_000;
    const oldResult = await services.exam.submit(
      student.id,
      started.attemptId,
      'manual',
      submittedAt,
    );
    expect(oldResult.totalScore).toBe(16);
    expect(oldResult.maxScore).toBe(16);

    const oldPrompt = opened.questions[0]?.prompt;
    expect(oldPrompt).toBeTruthy();

    const revised = testDefinitionSchema.parse(readSample('general'));
    revised.version = 2;
    const firstQuestion = revised.sections[0]?.questions[0];
    expect(firstQuestion).toBeDefined();
    if (firstQuestion) firstQuestion.prompt = `${firstQuestion.prompt} (revised)`;

    const secondImport = await services.testLibrary.import(JSON.stringify(revised), admin.id);
    expect(secondImport.version).toBe(2);

    const detail = await services.testLibrary.detail(admin.id, testId);
    expect(detail?.versions.map((version) => version.version)).toEqual([2, 1]);

    const oldResultAfter = await services.exam.getResult(student.id, started.attemptId);
    expect(oldResultAfter).toEqual(oldResult);

    const oldContext = await services.exam.getAttempt(student.id, started.attemptId);
    expect(oldContext.testVersion.version).toBe(1);
    expect(oldContext.testVersion.id).toBe(oldResult.testVersionId);
    expect(oldContext.questions[0]?.prompt).toBe(oldPrompt);

    const secondAttempt = await services.exam.startOrResume(student.id, testId);
    expect(secondAttempt.attemptId).not.toBe(started.attemptId);
    const newContext = await services.exam.getAttempt(student.id, secondAttempt.attemptId);
    expect(newContext.testVersion.version).toBe(2);
    expect(newContext.questions[0]?.prompt).toBe(`${oldPrompt} (revised)`);

    const history = await services.exam.history(student.id);
    expect(history.filter((item) => item.testId === testId).map((item) => item.testVersion)).toEqual(
      [2, 1],
    );
  });
});

describe('versioned result export', () => {
  it('exports the immutable attempt snapshot and validates every field', async () => {
    const definition = mixedDefinition();
    definition.id = 'phase4-export';
    definition.title = '??????? ???????';
    const testId = await importDefinition(definition);

    const started = await services.exam.startOrResume(student.id, testId);
    await saveResponse(started.attemptId, 'q1', { optionId: 'a' });
    const opened = await services.exam.getAttempt(student.id, started.attemptId);
    const submitted = await services.exam.submit(
      student.id,
      started.attemptId,
      'manual',
      Date.parse(opened.attempt.startedAt) + 30_000,
    );

    // Change the live library title and import a v2 with different wording. The export
    // must still describe the v1 snapshot that scored this attempt.
    const v2 = structuredClone(definition);
    v2.version = 2;
    v2.title = 'Renamed after the attempt';
    await services.testLibrary.import(JSON.stringify(v2), admin.id);

    const exported = await services.exam.exportResult(
      student.id,
      submitted.attemptId,
      student,
      '1.1.0-test',
    );

    expect(exported.fileName).toMatch(/^examforge-result-.+-v1-.+\.json$/);
    expect(exported.payload.test.title).toBe('??????? ???????');
    expect(exported.payload.test.version).toBe(1);
    expect(exported.payload.attempt.timeTakenSeconds).toBe(30);
    expect(exported.payload.questionResults).toHaveLength(6);
    expect(exported.payload.questionResults[0]).toMatchObject({
      questionId: 'q1',
      status: 'correct',
      marksAwarded: 4,
      selectedAnswer: { optionId: 'a' },
      correctAnswer: { optionId: 'a' },
    });
    expect(exported.payload.questionResults[3]).toMatchObject({
      questionId: 'q4',
      status: 'unanswered',
      selectedAnswer: null,
    });

    const roundTrip: unknown = JSON.parse(exported.json);
    expect(resultExportSchema.safeParse(roundTrip).success).toBe(true);
    expect(exported.json).toContain('??????? ???????');
    expect(exported.json).not.toContain('Renamed after the attempt');
    expect(exported.json).not.toContain('password');
    expect(exported.json).not.toContain('@example.com');
  });
});
