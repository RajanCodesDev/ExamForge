import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import type { DailyQuizRemote, RemoteDailyQuizRecord } from '@/services/dailyQuizRemote';
import {
  validateDailyQuizPayload,
  type DailyQuizPayload,
} from '@/domain/dailyQuiz';
import { createMemoryDriver } from '../helpers/sqlite';

class FakeDailyQuizRemote implements DailyQuizRemote {
  configured = true;
  error: Error | null = null;
  readonly records = new Map<string, RemoteDailyQuizRecord>();
  fetchCount = 0;

  isConfigured(): boolean {
    return this.configured;
  }

  async fetchDailyQuiz(
    date: string,
    paper: 'ASRB Prelims' | 'ASRB Mains',
  ): Promise<RemoteDailyQuizRecord | null> {
    this.fetchCount += 1;
    if (this.error) throw this.error;
    return this.records.get(`${date}|${paper}`) ?? null;
  }

  put(record: RemoteDailyQuizRecord): void {
    this.records.set(`${record.date}|${record.paper}`, record);
  }
}

function loadSamplePayload(): DailyQuizPayload {
  const file = path.resolve(process.cwd(), 'public/samples/sample-daily-quiz.json');
  const parsed = validateDailyQuizPayload(JSON.parse(readFileSync(file, 'utf8')) as unknown);
  if (!parsed.ok) {
    throw new Error(`sample daily quiz is invalid: ${parsed.errors[0]?.message ?? 'unknown'}`);
  }
  return structuredClone(parsed.value);
}

function remoteRecord(
  payload: DailyQuizPayload,
  revision = 1,
  uploadedAt = '2026-12-22T05:00:00.000Z',
): RemoteDailyQuizRecord {
  return {
    date: payload.date,
    paper: payload.paper,
    payload,
    revision,
    uploadedAt,
  };
}

async function setup(remote: DailyQuizRemote | null = new FakeDailyQuizRemote()) {
  const driver = await createMemoryDriver();
  const services = await createAppServices(driver, { dailyQuizRemote: remote });
  const user = await services.auth.createProfile({ username: 'daily.user', pin: '' });
  return { driver, services, remote, user };
}

describe('target paper preference', () => {
  it('starts unset for new profiles, validates updates, and persists changes', async () => {
    const { driver, services, user } = await setup();
    expect(user.targetPaper).toBeNull();

    await expect(
      services.auth.setTargetPaper(user.id, 'NET English' as never),
    ).rejects.toThrow(/ASRB Prelims or ASRB Mains/);
    await expect(
      services.auth.setTargetPaper('missing-user', 'ASRB Prelims'),
    ).rejects.toThrow(/could not be found/);

    const updated = await services.auth.setTargetPaper(user.id, 'ASRB Mains');
    expect(updated.targetPaper).toBe('ASRB Mains');
    expect((await services.auth.getUser(user.id))?.targetPaper).toBe('ASRB Mains');

    const rows = await driver.select<{ targetPaper: string | null }>(
      'SELECT target_paper AS targetPaper FROM users WHERE id = ?',
      [user.id],
    );
    expect(rows[0]?.targetPaper).toBe('ASRB Mains');

    await services.auth.setTargetPaper(user.id, 'ASRB Prelims');
    expect((await services.auth.getUser(user.id))?.targetPaper).toBe('ASRB Prelims');
    await driver.close();
  });
});

describe('daily quiz loading and caching', () => {
  it('validates, materializes, and caches today’s cloud paper as a standalone test', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    await services.auth.setTargetPaper(user.id, 'ASRB Prelims');
    const payload = loadSamplePayload();
    remote.put(remoteRecord(payload));

    const result = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.notice).toBeNull();
    expect(result.quiz).toMatchObject({
      date: '2026-12-22',
      paper: 'ASRB Prelims',
      title: payload.title,
      version: 1,
      durationSeconds: 1_800,
      totalQuestions: 30,
      totalMarks: 30,
      negativeMarks: 0.25,
      source: 'cloud',
      isToday: true,
      uploadedAt: '2026-12-22T05:00:00.000Z',
    });
    expect(result.quiz.sections.map((section) => section.title)).toEqual([
      'General Knowledge',
      'English',
    ]);
    expect(result.quiz.sections.map((section) => section.questionCount)).toEqual([15, 15]);
    expect(result.quiz.sections.map((section) => section.totalMarks)).toEqual([15, 15]);

    // Daily quizzes are not linked into the personal test library.
    expect(await services.testLibrary.list(user.id)).toEqual([]);
    expect(await services.testLibrary.detail(user.id, result.quiz.testId)).toBeNull();
    const imports = await driver.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM test_imports',
    );
    expect(imports[0]?.count).toBe(0);

    const cache = await driver.select<{
      date: string;
      paper: string;
      revision: number;
      testId: string;
    }>(
      `SELECT quiz_date AS date, paper, revision, test_id AS testId
       FROM daily_quiz_cache`,
    );
    expect(cache).toEqual([
      {
        date: '2026-12-22',
        paper: 'ASRB Prelims',
        revision: 1,
        testId: result.quiz.testId,
      },
    ]);

    // The existing exam engine can start, score, submit, and review the paper.
    const started = await services.exam.startOrResume(user.id, result.quiz.testId);
    expect(started.resumed).toBe(false);
    expect(await services.exam.resumable(user.id)).toHaveLength(1);

    const opened = await services.exam.getAttempt(user.id, started.attemptId);
    expect(opened.questions).toHaveLength(30);
    const first = opened.questions[0];
    const second = opened.questions[1];
    if (!first || !second) throw new Error('Expected at least two questions');
    if (first.type !== 'single_choice' || second.type !== 'single_choice') {
      throw new Error('Daily quiz questions should be single choice');
    }

    await services.exam.saveAnswer({
      userId: user.id,
      attemptId: started.attemptId,
      sourceQuestionId: first.id,
      answer: { optionId: first.correctOptionId },
      isMarked: false,
      isVisited: true,
      currentQuestionIndex: 1,
    });
    const wrongOption = second.options.find((option) => option.id !== second.correctOptionId);
    if (!wrongOption) throw new Error('Expected a wrong option');
    await services.exam.saveAnswer({
      userId: user.id,
      attemptId: started.attemptId,
      sourceQuestionId: second.id,
      answer: { optionId: wrongOption.id },
      isMarked: false,
      isVisited: true,
      currentQuestionIndex: 2,
    });

    const submitted = await services.exam.submit(user.id, started.attemptId, 'manual');
    expect(submitted.totalScore).toBe(0.75);
    expect(submitted.maxScore).toBe(30);
    expect(submitted.correctCount).toBe(1);
    expect(submitted.incorrectCount).toBe(1);
    expect(submitted.unansweredCount).toBe(28);

    const history = await services.exam.history(user.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      attemptId: started.attemptId,
      testId: result.quiz.testId,
      testTitle: payload.title,
      status: 'submitted',
    });
    expect((await services.exam.getAttempt(user.id, started.attemptId)).test.id).toBe(
      result.quiz.testId,
    );

    await driver.close();
  });

  it('keeps the cached version for an identical retry and adds a new immutable version when content changes', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    const payload = loadSamplePayload();
    remote.put(remoteRecord(payload));

    const first = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(first.status).toBe('ready');
    if (first.status !== 'ready') return;

    const retry = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(retry.status).toBe('ready');
    if (retry.status !== 'ready') return;
    expect(retry.quiz.testId).toBe(first.quiz.testId);
    expect(retry.quiz.testVersionId).toBe(first.quiz.testVersionId);
    expect(retry.quiz.version).toBe(1);
    let versions = await driver.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM test_versions',
    );
    expect(versions[0]?.count).toBe(1);

    const changed = structuredClone(payload);
    changed.gk[0] = { ...changed.gk[0]!, prompt: 'A replacement GK question for the retry?' };
    changed.english[0] = {
      ...changed.english[0]!,
      prompt: 'A replacement English question for the retry?',
    };
    remote.put(remoteRecord(changed, 2, '2026-12-22T06:00:00.000Z'));

    const updated = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(updated.status).toBe('ready');
    if (updated.status !== 'ready') return;
    expect(updated.quiz.testId).toBe(first.quiz.testId);
    expect(updated.quiz.version).toBe(2);
    expect(updated.quiz.testVersionId).not.toBe(first.quiz.testVersionId);

    versions = await driver.select<{ count: number }>('SELECT COUNT(*) AS count FROM test_versions');
    expect(versions[0]?.count).toBe(2);
    const cache = await driver.select<{ revision: number }>(
      'SELECT revision FROM daily_quiz_cache WHERE quiz_date = ? AND paper = ?',
      [payload.date, payload.paper],
    );
    expect(cache[0]?.revision).toBe(2);

    // Both immutable versions remain readable for historical attempts.
    const definition = await services.exam.latestVersion(first.quiz.testId);
    expect(definition?.version).toBe(2);
    await driver.close();
  });

  it('uses the profile target paper by default and lets the caller override it', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    await services.auth.setTargetPaper(user.id, 'ASRB Mains');
    const prelims = loadSamplePayload();
    const mains = { ...structuredClone(prelims), paper: 'ASRB Mains' as const };
    remote.put(remoteRecord(prelims));
    remote.put(remoteRecord(mains));

    const byDefault = await services.dailyQuiz.loadForUser(user.id, { date: prelims.date });
    expect(byDefault.status).toBe('ready');
    if (byDefault.status !== 'ready') return;
    expect(byDefault.quiz.paper).toBe('ASRB Mains');
    expect(byDefault.quiz.testId).not.toContain('prelims');

    const overridden = await services.dailyQuiz.loadForUser(user.id, {
      date: prelims.date,
      paper: 'ASRB Prelims',
    });
    expect(overridden.status).toBe('ready');
    if (overridden.status !== 'ready') return;
    expect(overridden.quiz.paper).toBe('ASRB Prelims');

    await expect(
      services.dailyQuiz.loadForUser(user.id, { date: '2026-02-30' }),
    ).rejects.toThrow(/valid quiz date/);
    await expect(
      services.dailyQuiz.loadForUser('missing-user', { date: prelims.date }),
    ).rejects.toThrow(/Sign in/);
    await driver.close();
  });

  it('falls back to today’s cached copy and then the latest download when offline', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    const payload = loadSamplePayload();
    remote.put(remoteRecord(payload));

    const online = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(online.status).toBe('ready');
    if (online.status !== 'ready') return;

    remote.error = new Error('network unavailable');
    const offlineToday = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(offlineToday.status).toBe('ready');
    if (offlineToday.status !== 'ready') return;
    expect(offlineToday.quiz.source).toBe('cache');
    expect(offlineToday.quiz.isToday).toBe(true);
    expect(offlineToday.quiz.testId).toBe(online.quiz.testId);
    expect(offlineToday.notice).toMatch(/server is unreachable/i);

    const nextDay = await services.dailyQuiz.loadForUser(user.id, { date: '2026-12-23' });
    expect(nextDay.status).toBe('ready');
    if (nextDay.status !== 'ready') return;
    expect(nextDay.quiz.source).toBe('cache');
    expect(nextDay.quiz.date).toBe('2026-12-22');
    expect(nextDay.quiz.isToday).toBe(false);
    expect(nextDay.notice).toMatch(/latest downloaded Daily Quiz from 2026-12-22/);

    // When the server is reachable and reports no row for today, do not silently
    // substitute an older paper: report that today's paper is not published yet.
    remote.error = null;
    const missingToday = await services.dailyQuiz.loadForUser(user.id, { date: '2026-12-23' });
    expect(missingToday.status).toBe('unavailable');
    if (missingToday.status === 'unavailable') {
      expect(missingToday.reason).toBe('not_published');
    }

    // A cached copy for the requested day is preferred over an older download.
    remote.error = new Error('offline');
    const exactAgain = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(exactAgain.status).toBe('ready');
    if (exactAgain.status !== 'ready') return;
    expect(exactAgain.quiz.date).toBe(payload.date);
    expect(exactAgain.notice).toMatch(/saved copy of today's paper/i);

    await driver.close();
  });

  it('reports not-published, offline, and invalid states without caching bad payloads', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    const payload = loadSamplePayload();

    const notPublished = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(notPublished).toEqual({
      status: 'unavailable',
      date: payload.date,
      paper: 'ASRB Prelims',
      reason: 'not_published',
      message: "Today's Daily Quiz has not been published yet. Check back later.",
    });

    const invalidPayload = structuredClone(payload);
    invalidPayload.gk = invalidPayload.gk.slice(0, 14);
    remote.put(remoteRecord(invalidPayload));
    const invalid = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(invalid.status).toBe('unavailable');
    if (invalid.status === 'unavailable') {
      expect(invalid.reason).toBe('invalid');
    }

    const mismatched = loadSamplePayload();
    mismatched.paper = 'ASRB Mains';
    remote.put({
      date: payload.date,
      paper: 'ASRB Prelims',
      payload: mismatched,
      revision: 1,
      uploadedAt: null,
    });
    const mismatch = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(mismatch.status).toBe('unavailable');
    if (mismatch.status === 'unavailable') {
      expect(mismatch.reason).toBe('invalid');
    }

    remote.records.clear();
    remote.error = new Error('network down');
    const offline = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(offline.status).toBe('unavailable');
    if (offline.status === 'unavailable') {
      expect(offline.reason).toBe('offline');
      expect(offline.message).toMatch(/Check your connection/);
    }

    const tests = await driver.select<{ count: number }>('SELECT COUNT(*) AS count FROM tests');
    const cache = await driver.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM daily_quiz_cache',
    );
    expect(tests[0]?.count).toBe(0);
    expect(cache[0]?.count).toBe(0);
    await driver.close();
  });

  it('reports a clear offline state when no remote is configured and nothing is cached', async () => {
    const { driver, services, user } = await setup(null);
    const result = await services.dailyQuiz.loadForUser(user.id, { date: '2026-12-22' });
    expect(result.status).toBe('unavailable');
    if (result.status === 'unavailable') {
      expect(result.reason).toBe('offline');
      expect(result.message).toMatch(/not available offline yet/i);
    }
    await driver.close();
  });
});
