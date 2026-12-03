import { beforeAll, describe, expect, it } from 'vitest';
import type { WebSqliteDriver } from '@/data/sqlite/webDriver';
import type { User } from '@/domain/entities';
import type { LeaderboardRepository, LeaderboardRow } from '@/data/repositories/interfaces';
import { AppError } from '@/domain/errors';
import { createAppServices, type AppServices } from '@/services';
import { LeaderboardService } from '@/services/leaderboardService';
import { createMemoryDriver } from '../helpers/sqlite';

const ADMIN_PASSWORD = 'AdminPass1!';
const STUDENT_PASSWORD = 'StudentPass2!';
const OTHER_PASSWORD = 'OtherPass3!';

let driver: WebSqliteDriver;
let services: AppServices;
let admin: User;
let student: User;
let other: User;
let testId: string;

function definition(id: string, title: string, subject: string) {
  return {
    schemaVersion: '1.0',
    id,
    version: 1,
    title,
    category: 'Practice',
    subject,
    difficulty: 'easy',
    durationSeconds: 600,
    passingMarks: 0,
    sections: [
      {
        id: `${id}-section`,
        title: 'Main',
        questions: [
          {
            id: 'q1',
            type: 'single_choice',
            prompt: 'Pick A',
            marks: 2,
            tags: ['alpha'],
            options: [
              { id: 'a', text: 'A' },
              { id: 'b', text: 'B' },
            ],
            correctOptionId: 'a',
          },
          {
            id: 'q2',
            type: 'single_choice',
            prompt: 'Pick A again',
            marks: 2,
            tags: ['beta'],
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

async function submitAttempt(
  app: AppServices,
  userId: string,
  targetTestId: string,
  answer: (sourceId: string) => { optionId: string } | null,
): Promise<{ attemptId: string; percentage: number }> {
  const started = await app.exam.startOrResume(userId, targetTestId);
  const context = await app.exam.getAttempt(userId, started.attemptId);
  for (const question of context.questions) {
    const response = answer(question.id);
    if (!response) continue;
    await app.exam.saveAnswer({
      userId,
      attemptId: started.attemptId,
      sourceQuestionId: question.id,
      answer: response,
      isMarked: false,
      isVisited: true,
      currentQuestionIndex: 0,
    });
  }
  const result = await app.exam.submit(userId, started.attemptId, 'manual');
  return { attemptId: started.attemptId, percentage: result.percentage };
}

beforeAll(async () => {
  driver = await createMemoryDriver();
  services = await createAppServices(driver);

  admin = await services.auth.register({
    username: 'phase6.admin',
    email: 'phase6.admin@example.com',
    password: ADMIN_PASSWORD,
    confirmPassword: ADMIN_PASSWORD,
  });
  student = await services.auth.register({
    username: 'phase6.student',
    email: 'phase6.student@example.com',
    password: STUDENT_PASSWORD,
    confirmPassword: STUDENT_PASSWORD,
  });
  other = await services.auth.register({
    username: 'phase6.other',
    email: 'phase6.other@example.com',
    password: OTHER_PASSWORD,
    confirmPassword: OTHER_PASSWORD,
  });

  const imported = await services.testLibrary.import(
    JSON.stringify(definition('phase6-general', 'Phase 6 General', 'General Knowledge')),
    admin.id,
  );
  testId = imported.testId;
});

describe('accounts and session identity', () => {
  it('provisions the first account as admin and later accounts as students', async () => {
    expect(admin.role).toBe('admin');
    expect(student.role).toBe('student');
    expect(other.role).toBe('student');
    expect(await services.auth.userCount()).toBe(3);
  });

  it('rejects duplicates and does not reveal a registered email during registration', async () => {
    await expect(
      services.auth.register({
        username: 'phase6.admin',
        email: 'another@example.com',
        password: 'AnotherPass1!',
        confirmPassword: 'AnotherPass1!',
      }),
    ).rejects.toThrow(/username is already taken/i);

    await expect(
      services.auth.register({
        username: 'phase6.new',
        email: 'phase6.admin@example.com',
        password: 'AnotherPass1!',
        confirmPassword: 'AnotherPass1!',
      }),
    ).rejects.toMatchObject({
      code: 'duplicate_account',
      message: 'An account with those details already exists',
    });
  });

  it('stores only a salted hash and gives the same generic login error for both failure modes', async () => {
    const rows = await driver.select<{ passwordHash: string }>(
      'SELECT password_hash AS passwordHash FROM users WHERE id = ?',
      [admin.id],
    );
    const hash = rows[0]?.passwordHash ?? '';
    expect(hash).toMatch(/^pbkdf2_sha256\$\d+\$/);
    expect(hash).not.toContain(ADMIN_PASSWORD);

    await expect(
      services.auth.login({ identifier: 'phase6.admin', password: 'WrongPass1!' }),
    ).rejects.toMatchObject({ code: 'invalid_credentials', message: 'Invalid username or password' });
    await expect(
      services.auth.login({ identifier: 'missing.account', password: 'WrongPass1!' }),
    ).rejects.toMatchObject({ code: 'invalid_credentials', message: 'Invalid username or password' });

    const byName = await services.auth.login({
      identifier: 'phase6.admin',
      password: ADMIN_PASSWORD,
    });
    const byEmail = await services.auth.login({
      identifier: 'PHASE6.ADMIN@EXAMPLE.COM',
      password: ADMIN_PASSWORD,
    });
    expect(byName.id).toBe(admin.id);
    expect(byEmail.id).toBe(admin.id);
  });

  it('restores a persisted session only for an existing user id', async () => {
    expect((await services.auth.getUser(student.id))?.username).toBe('phase6.student');
    expect(await services.auth.getUser('missing-user-id')).toBeNull();
  });

  it('changes a password after verifying the current one', async () => {
    await expect(
      services.auth.changePassword(student.id, {
        currentPassword: 'WrongPass1!',
        newPassword: 'StudentPass9!',
        confirmPassword: 'StudentPass9!',
      }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' });

    await expect(
      services.auth.changePassword(student.id, {
        currentPassword: STUDENT_PASSWORD,
        newPassword: STUDENT_PASSWORD,
        confirmPassword: STUDENT_PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'validation' });

    await services.auth.changePassword(student.id, {
      currentPassword: STUDENT_PASSWORD,
      newPassword: 'StudentPass9!',
      confirmPassword: 'StudentPass9!',
    });

    await expect(
      services.auth.login({ identifier: 'phase6.student', password: STUDENT_PASSWORD }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' });
    const signedIn = await services.auth.login({
      identifier: 'phase6.student',
      password: 'StudentPass9!',
    });
    expect(signedIn.id).toBe(student.id);
  });
});

describe('library access for every local profile', () => {
  it('allows a student profile to import, read history, archive, and export', async () => {
    const text = JSON.stringify(definition('phase6-shared', 'Shared library', 'General Knowledge'));

    const imported = await services.testLibrary.import(text, student.id);
    expect(imported.status).toBe('imported');
    expect(await services.testLibrary.imports(student.id)).not.toHaveLength(0);

    await services.testLibrary.setArchived(student.id, imported.testId, true);
    expect(
      (await services.testLibrary.list(student.id, { includeArchived: true })).find(
        (row) => row.id === imported.testId,
      )?.archivedAt,
    ).not.toBeNull();
    await services.testLibrary.setArchived(student.id, imported.testId, false);

    const exported = await services.testLibrary.exportDefinition(
      student.id,
      imported.testId,
      1,
    );
    expect(JSON.parse(exported.json)).toMatchObject({ id: 'phase6-shared', version: 1 });
  });

  it('still rejects writes that name a profile which does not exist', async () => {
    await expect(services.testLibrary.imports('missing-profile-id')).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      services.testLibrary.import(
        JSON.stringify(definition('phase6-ghost', 'Ghost', 'General Knowledge')),
        'missing-profile-id',
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('archives and restores without deleting history', async () => {
    await services.testLibrary.setArchived(admin.id, testId, true);
    expect(await services.testLibrary.list(student.id)).toHaveLength(1);
    expect(
      await services.testLibrary.list(student.id, { includeArchived: true }),
    ).toHaveLength(2);
    await expect(services.exam.startOrResume(other.id, testId)).rejects.toMatchObject({
      code: 'test_archived',
    });

    await services.testLibrary.setArchived(admin.id, testId, false);
    expect(await services.testLibrary.list(student.id)).toHaveLength(2);
  });
});

describe('user isolation, profile metrics, and leaderboard', () => {
  it('keeps attempts, results, history, and dashboard metrics scoped to their owner', async () => {
    const studentAttempt = await submitAttempt(services, student.id, testId, (sourceId) =>
      sourceId === 'q1' ? { optionId: 'a' } : { optionId: 'b' },
    );
    expect(studentAttempt.percentage).toBe(50);

    const otherAttempt = await submitAttempt(services, other.id, testId, () => ({
      optionId: 'a',
    }));
    expect(otherAttempt.percentage).toBe(100);

    const studentDashboard = await services.analytics.dashboard(student.id);
    expect(studentDashboard).toMatchObject({
      completedCount: 1,
      attemptCount: 1,
      completedTestCount: 1,
      averagePercentage: 50,
      highestPercentage: 50,
      accuracy: 50,
    });

    const otherDashboard = await services.analytics.dashboard(other.id);
    expect(otherDashboard).toMatchObject({
      completedCount: 1,
      averagePercentage: 100,
      accuracy: 100,
    });

    expect((await services.exam.history(student.id)).map((row) => row.attemptId)).toEqual([
      studentAttempt.attemptId,
    ]);
    expect((await services.exam.history(other.id)).map((row) => row.attemptId)).toEqual([
      otherAttempt.attemptId,
    ]);

    await expect(
      services.exam.getResult(student.id, otherAttempt.attemptId),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      services.exam.getAttempt(other.id, studentAttempt.attemptId),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('ranks the best result per account and requires one test for raw metrics', async () => {
    const percentage = await services.leaderboard.ranking(student.id, { testId }, 'percentage');
    expect(percentage.map((entry) => [entry.username, entry.percentage])).toEqual([
      ['phase6.other', 100],
      ['phase6.student', 50],
    ]);
    expect(percentage[1]?.isCurrentUser).toBe(true);

    const score = await services.leaderboard.ranking(other.id, { testId }, 'score');
    expect(score[0]?.username).toBe('phase6.other');
    expect(score[0]?.totalScore).toBe(4);

    const accuracy = await services.leaderboard.ranking(other.id, { testId }, 'accuracy');
    expect(accuracy[0]?.accuracy).toBe(100);

    const time = await services.leaderboard.ranking(other.id, { testId }, 'time');
    expect(time).toHaveLength(2);
    expect(time[0]?.timeTakenSeconds).toBeLessThanOrEqual(time[1]?.timeTakenSeconds ?? 0);

    await expect(
      services.leaderboard.ranking(student.id, {}, 'score'),
    ).rejects.toMatchObject({ code: 'leaderboard_test_required' });
  });

  it('breaks complete metric ties by attempt id deterministically', async () => {
    const base: Omit<LeaderboardRow, 'attemptId' | 'userId' | 'username'> = {
      testId: 'tie-test',
      testTitle: 'Tie Test',
      totalScore: 5,
      maxScore: 10,
      percentage: 50,
      accuracy: 50,
      timeTakenSeconds: 30,
      createdAt: '2026-08-01T10:00:00.000Z',
    };
    const rows: LeaderboardRow[] = [
      { ...base, attemptId: 'attempt-b', userId: 'user-b', username: 'bravo' },
      { ...base, attemptId: 'attempt-a', userId: 'user-a', username: 'alpha' },
    ];
    const repository: LeaderboardRepository = { list: async () => rows };
    const ranking = await new LeaderboardService(repository).ranking(
      'user-a',
      { testId: 'tie-test' },
      'percentage',
    );
    expect(ranking.map((entry) => entry.attemptId)).toEqual(['attempt-a', 'attempt-b']);
    expect(ranking.map((entry) => entry.rank)).toEqual([1, 2]);
  });

  it('returns a stable empty ranking for filters that match nothing', async () => {
    const empty = await services.leaderboard.ranking(student.id, {
      testId,
      from: '2026-09-01',
      to: '2026-09-02',
    });
    expect(empty).toEqual([]);
  });
});

describe('authorization error type', () => {
  it('is a typed application error rather than a thrown string', async () => {
    try {
      await services.testLibrary.imports('missing-profile-id');
      throw new Error('Expected authorization to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('forbidden');
    }
  });
});
