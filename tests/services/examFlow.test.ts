import { beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@/domain/entities';
import { AppError } from '@/domain/errors';
import { isExpired } from '@/domain/timer';
import { createAppServices, type AppServices } from '@/services';
import type { WebSqliteDriver } from '@/data/sqlite/webDriver';
import { createMemoryDriver } from '../helpers/sqlite';
import { correctResponse, readSampleText } from '../helpers/samples';

let driver: WebSqliteDriver;
let services: AppServices;
let admin: User;
let student: User;
let generalTestId: string;

beforeAll(async () => {
  driver = await createMemoryDriver();
  services = await createAppServices(driver);

  admin = await services.auth.register({
    username: 'admin.user',
    email: 'admin@example.com',
    password: 'StrongPass1!',
    confirmPassword: 'StrongPass1!',
  });
  student = await services.auth.register({
    username: 'student.one',
    email: 'student@example.com',
    password: 'StrongPass2!',
    confirmPassword: 'StrongPass2!',
  });

  const text = readSampleText('general');
  const imported = await services.testLibrary.import(text, admin.id);
  generalTestId = imported.testId;
});

describe('local accounts', () => {
  it('creates normal local accounts without first-user promotion', () => {
    expect(admin.role).toBe('student');
    expect(student.role).toBe('student');
  });

  it('authenticates by username or email without storing plaintext passwords', async () => {
    const byUsername = await services.auth.login({
      identifier: 'student.one',
      password: 'StrongPass2!',
    });
    expect(byUsername.id).toBe(student.id);

    const byEmail = await services.auth.login({
      identifier: 'admin@example.com',
      password: 'StrongPass1!',
    });
    expect(byEmail.role).toBe('student');

    await expect(
      services.auth.login({ identifier: 'student.one', password: 'wrong-password' }),
    ).rejects.toThrow(/invalid username or password/i);

    const rows = await driver.select<{ passwordHash: string }>(
      'SELECT password_hash AS passwordHash FROM users WHERE id = ?',
      [student.id],
    );
    expect(rows[0]?.passwordHash).toMatch(/^pbkdf2_sha256\$600000\$/);
    expect(rows[0]?.passwordHash).not.toContain('StrongPass2!');
  });
});

describe('versioned test import', () => {
  it('stores a version snapshot and treats an identical re-import as a no-op', async () => {
    const text = readSampleText('general');
    const before = await services.testLibrary.detail(admin.id, generalTestId);
    expect(before?.versions).toHaveLength(1);
    expect(before?.versions[0]?.contentHash).toMatch(/^[a-f0-9]{64}$/);

    const again = await services.testLibrary.import(text, admin.id);
    expect(again.status).toBe('noop');
    expect(again.testId).toBe(generalTestId);

    const after = await services.testLibrary.detail(admin.id, generalTestId);
    expect(after?.versions).toHaveLength(1);
  });

  it('rejects changed content that reuses an existing version number', async () => {
    const parsed = JSON.parse(readSampleText('general')) as { title: string };
    parsed.title = 'General Knowledge Sampler (changed)';
    await expect(services.testLibrary.import(JSON.stringify(parsed), admin.id)).rejects.toBeInstanceOf(
      AppError,
    );
    const detail = await services.testLibrary.detail(admin.id, generalTestId);
    expect(detail?.versions).toHaveLength(1);
  });

  it('rejects identical content under a higher version number', async () => {
    const parsed = JSON.parse(readSampleText('general')) as { version: number };
    parsed.version = 2;
    await expect(services.testLibrary.import(JSON.stringify(parsed), admin.id)).rejects.toThrow(
      /already imported as version 1/i,
    );
    const detail = await services.testLibrary.detail(admin.id, generalTestId);
    expect(detail?.versions).toHaveLength(1);
  });
});

describe('exam lifecycle', () => {
  it('persists answers, derives the deadline, resumes, and stores an immutable result', async () => {
    const started = await services.exam.startOrResume(student.id, generalTestId);
    expect(started.resumed).toBe(false);

    const opened = await services.exam.getAttempt(student.id, started.attemptId);
    expect(opened.attempt.status).toBe('in_progress');
    expect(opened.questions).toHaveLength(8);
    const storedDeadline = opened.attempt.deadlineAt;

    const first = opened.questions[0];
    expect(first).toBeDefined();
    if (!first) return;

    await services.exam.saveAnswer({
      userId: student.id,
      attemptId: started.attemptId,
      sourceQuestionId: first.id,
      answer: correctResponse(first),
      isMarked: true,
      isVisited: true,
      currentQuestionIndex: 3,
    });

    // A fresh read simulates reopening the app: the answer and deadline survive.
    const resumed = await services.exam.getAttempt(student.id, started.attemptId);
    expect(resumed.attempt.deadlineAt).toBe(storedDeadline);
    expect(resumed.attempt.currentQuestionIndex).toBe(3);
    const savedAnswer = resumed.answers.find(
      (answer) => answer.questionSnapshot.id === first.id,
    );
    expect(savedAnswer?.isMarked).toBe(true);
    expect(savedAnswer?.answer).toEqual(correctResponse(first));

    const resumable = await services.exam.resumable(student.id);
    expect(resumable.map((item) => item.attempt.id)).toContain(started.attemptId);

    for (const answer of resumed.answers) {
      const response = correctResponse(answer.questionSnapshot);
      await services.exam.saveAnswer({
        userId: student.id,
        attemptId: started.attemptId,
        sourceQuestionId: answer.questionSnapshot.id,
        answer: response,
        isMarked: false,
        isVisited: true,
        currentQuestionIndex: 0,
      });
    }

    const result = await services.exam.submit(student.id, started.attemptId, 'manual');
    expect(result.totalScore).toBe(16);
    expect(result.maxScore).toBe(16);
    expect(result.percentage).toBe(100);
    expect(result.correctCount).toBe(8);
    expect(result.unansweredCount).toBe(0);
    expect(result.timeTakenSeconds).toBeGreaterThanOrEqual(0);

    // Submission is idempotent; the existing result is returned, not rewritten.
    const repeated = await services.exam.submit(student.id, started.attemptId, 'manual');
    expect(repeated.id).toBe(result.id);

    // Autosave after submission is ignored by the guarded update.
    const afterSubmit = await services.exam.getAttempt(student.id, started.attemptId);
    const firstAfter = afterSubmit.answers.find(
      (answer) => answer.questionSnapshot.id === first.id,
    );
    await services.exam.saveAnswer({
      userId: student.id,
      attemptId: started.attemptId,
      sourceQuestionId: first.id,
      answer: null,
      isMarked: false,
      isVisited: false,
      currentQuestionIndex: 0,
    });
    const reread = await services.exam.getAttempt(student.id, started.attemptId);
    const firstReread = reread.answers.find(
      (answer) => answer.questionSnapshot.id === first.id,
    );
    expect(firstReread?.answer).toEqual(firstAfter?.answer);

    const history = await services.exam.history(student.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      attemptId: started.attemptId,
      status: 'submitted',
      totalScore: 16,
      maxScore: 16,
      percentage: 100,
    });

    const ranking = await services.leaderboard.ranking(student.id, {}, 'percentage');
    expect(ranking).toHaveLength(1);
    expect(ranking[0]).toMatchObject({ username: 'student.one', isCurrentUser: true, rank: 1 });

    await expect(
      driver.execute('UPDATE attempt_results SET total_score = 0 WHERE attempt_id = ?', [
        started.attemptId,
      ]),
    ).rejects.toThrow(/immutable/i);

    await expect(
      driver.execute('DELETE FROM test_versions WHERE test_id = ?', [generalTestId]),
    ).rejects.toThrow(/cannot be deleted/i);

    const attempts = await driver.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM attempt_results WHERE attempt_id = ?',
      [started.attemptId],
    );
    expect(attempts[0]?.count).toBe(1);
  });

  it('records a timed submission taken from the persisted deadline helpers', async () => {
    const started = await services.exam.startOrResume(student.id, generalTestId);
    const result = await services.exam.submit(student.id, started.attemptId, 'timer');
    expect(result.percentage).toBe(0);
    expect(result.unansweredCount).toBe(8);

    const context = await services.exam.getAttempt(student.id, started.attemptId);
    expect(context.attempt.status).toBe('submitted');
    expect(context.attempt.submittedVia).toBe('timer');
  });

  it('auto-submits an expired attempt exactly once even under concurrent calls', async () => {    const started = await services.exam.startOrResume(student.id, generalTestId);
    const now = Date.now();
    await driver.execute(
      `UPDATE test_attempts SET started_at = ?, deadline_at = ? WHERE id = ?`,
      [
        new Date(now - 20 * 60_000).toISOString(),
        new Date(now - 60_000).toISOString(),
        started.attemptId,
      ],
    );

    const expired = await services.exam.getAttempt(student.id, started.attemptId);
    expect(isExpired(expired.attempt.deadlineAt, now)).toBe(true);

    const [first, second] = await Promise.all([
      services.exam.submit(student.id, started.attemptId, 'timer', now),
      services.exam.submit(student.id, started.attemptId, 'timer', now),
    ]);
    expect(second.id).toBe(first.id);
    expect(first.timeTakenSeconds).toBe(900);
    expect(first.unansweredCount).toBe(8);

    const rows = await driver.select<{
      status: string;
      submittedVia: string | null;
      resultCount: number;
    }>(
      `SELECT a.status, a.submitted_via AS submittedVia,
              (SELECT COUNT(*) FROM attempt_results r WHERE r.attempt_id = a.id) AS resultCount
       FROM test_attempts a WHERE a.id = ?`,
      [started.attemptId],
    );
    expect(rows[0]).toEqual({
      status: 'submitted',
      submittedVia: 'timer',
      resultCount: 1,
    });

    const lateAnswer = await driver.select<{ answerJson: string | null }>(
      `SELECT answer_json AS answerJson FROM attempt_answers
       WHERE attempt_id = ? ORDER BY position LIMIT 1`,
      [started.attemptId],
    );
    expect(lateAnswer[0]?.answerJson).toBeNull();
  });

  it('freezes the deadline while paused and excludes paused time from the result', async () => {
    const T0 = Date.parse('2026-12-04T09:00:00.000Z');
    const isoAt = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();
    const started = await services.exam.startOrResume(student.id, generalTestId);
    await driver.execute(
      `UPDATE test_attempts SET started_at = ?, deadline_at = ? WHERE id = ?`,
      [isoAt(0), isoAt(15 * 60_000), started.attemptId],
    );

    const paused = await services.exam.pause(student.id, started.attemptId, T0 + 120_000);
    expect(paused.pausedAt).toBe(isoAt(120_000));
    expect(paused.deadlineAt).toBe(isoAt(15 * 60_000));

    // Reopening the app reads the pause from SQLite, not from component state.
    const reopened = await services.exam.getAttempt(student.id, started.attemptId);
    expect(reopened.attempt.pausedAt).toBe(isoAt(120_000));
    expect(reopened.attempt.pausedSeconds).toBe(0);

    const resumable = await services.exam.resumable(student.id);
    expect(resumable.find((item) => item.attempt.id === started.attemptId)?.attempt.pausedAt).toBe(
      isoAt(120_000),
    );

    // 180 seconds later the deadline moves forward by exactly the pause duration.
    const resumed = await services.exam.resume(student.id, started.attemptId, T0 + 300_000);
    expect(resumed.pausedAt).toBeNull();
    expect(resumed.pausedSeconds).toBe(180);
    expect(resumed.deadlineAt).toBe(isoAt(15 * 60_000 + 180_000));

    const result = await services.exam.submit(
      student.id,
      started.attemptId,
      'manual',
      T0 + 480_000,
    );
    expect(result.timeTakenSeconds).toBe(300);
    expect(result.unansweredCount).toBe(8);
  });

  it('refuses to pause an expired attempt and treats duplicate pause/resume calls as no-ops', async () => {
    const T0 = Date.parse('2026-12-04T10:00:00.000Z');
    const isoAt = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();
    const started = await services.exam.startOrResume(student.id, generalTestId);
    await driver.execute(
      `UPDATE test_attempts SET started_at = ?, deadline_at = ? WHERE id = ?`,
      [isoAt(0), isoAt(10 * 60_000), started.attemptId],
    );

    await expect(
      services.exam.pause(student.id, started.attemptId, T0 + 10 * 60_000),
    ).rejects.toThrow(/time is up/i);

    const firstPause = await services.exam.pause(student.id, started.attemptId, T0 + 60_000);
    const secondPause = await services.exam.pause(student.id, started.attemptId, T0 + 90_000);
    expect(secondPause.pausedAt).toBe(firstPause.pausedAt);

    const firstResume = await services.exam.resume(student.id, started.attemptId, T0 + 120_000);
    const secondResume = await services.exam.resume(student.id, started.attemptId, T0 + 300_000);
    expect(secondResume.deadlineAt).toBe(firstResume.deadlineAt);
    expect(secondResume.pausedSeconds).toBe(firstResume.pausedSeconds);

    await services.exam.submit(student.id, started.attemptId, 'manual', T0 + 150_000);
  });
});
