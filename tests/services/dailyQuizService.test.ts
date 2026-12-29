import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import type {
  DailyQuizRemote,
  RemoteDailyQuizListItem,
  RemoteDailyQuizRecord,
} from '@/services/dailyQuizRemote';
import {
  validateDailyQuizPayload,
  type DailyQuizPayload,
} from '@/domain/dailyQuiz';
import { createMemoryDriver } from '../helpers/pglite';

class FakeDailyQuizRemote implements DailyQuizRemote {
  configured = true;
  error: Error | null = null;
  readonly records = new Map<string, RemoteDailyQuizRecord>();
  fetchCount = 0;

  isConfigured(): boolean {
    return this.configured;
  }

  async fetchDailyQuiz(date: string, paper: string): Promise<RemoteDailyQuizRecord | null> {
    this.fetchCount += 1;
    if (this.error) throw this.error;
    return this.records.get(`${date}|${paper}`) ?? null;
  }

  async listDailyQuizzes(options: {
    paper?: string;
    limit?: number;
  } = {}): Promise<RemoteDailyQuizListItem[]> {
    if (this.error) throw this.error;
    const paper = options.paper?.trim().toLowerCase();
    return [...this.records.values()]
      .filter((record) => !paper || record.paper.toLowerCase() === paper)
      .sort((left, right) => right.date.localeCompare(left.date) || left.paper.localeCompare(right.paper))
      .slice(0, options.limit ?? 120)
      .map((record) => {
        const payload = record.payload as { title?: unknown };
        const title =
          typeof payload?.title === 'string' && payload.title.trim().length > 0
            ? payload.title.trim()
            : `${record.paper} Daily Quiz - ${record.date}`;
        return {
          date: record.date,
          paper: record.paper,
          title,
          revision: record.revision,
          uploadedAt: record.uploadedAt,
          testId: null,
        };
      });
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
  it('accepts any exam library type, validates updates, and persists changes', async () => {
    const { driver, services, user } = await setup();
    expect(user.targetPaper).toBeNull();

    await expect(services.auth.setTargetPaper(user.id, 'A')).rejects.toThrow(
      /valid exam paper/i,
    );
    await expect(
      services.auth.setTargetPaper(user.id, 'x'.repeat(81)),
    ).rejects.toThrow(/valid exam paper/i);
    await expect(
      services.auth.setTargetPaper('missing-user', 'ASRB Prelims'),
    ).rejects.toThrow(/could not be found/);

    const updated = await services.auth.setTargetPaper(user.id, 'ASRB Mains');
    expect(updated.targetPaper).toBe('ASRB Mains');
    expect((await services.auth.getUser(user.id))?.targetPaper).toBe('ASRB Mains');

    const normalized = await services.auth.setTargetPaper(user.id, '  NET   English  ');
    expect(normalized.targetPaper).toBe('NET English');
    expect((await services.auth.getUser(user.id))?.targetPaper).toBe('NET English');

    // Admin-created exam library types are valid target papers too.
    const net = await services.auth.setTargetPaper(user.id, 'NET');
    expect(net.targetPaper).toBe('NET');
    expect((await services.auth.getUser(user.id))?.targetPaper).toBe('NET');

    await expect(
      driver.query(`update public.profiles set target_paper = 'X' where id = $1`, [user.id]),
    ).rejects.toThrow();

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
    const cache = await services.rpc.rpc<Record<string, unknown>>('app_daily_quiz_cache_get', {
      p_date: '2026-12-22',
      p_paper: 'ASRB Prelims',
    });
    expect(cache).toMatchObject({
      date: '2026-12-22',
      paper: 'ASRB Prelims',
      revision: 1,
      testId: result.quiz.testId,
    });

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
    // versions count not checked directly

    const changed = structuredClone(payload);
    changed.gk![0] = { ...changed.gk![0]!, prompt: 'A replacement GK question for the retry?' };
    changed.english![0] = {
      ...changed.english![0]!,
      prompt: 'A replacement English question for the retry?',
    };
    remote.put(remoteRecord(changed, 2, '2026-12-22T06:00:00.000Z'));

    const updated = await services.dailyQuiz.loadForUser(user.id, { date: payload.date });
    expect(updated.status).toBe('ready');
    if (updated.status !== 'ready') return;
    expect(updated.quiz.testId).toBe(first.quiz.testId);
    expect(updated.quiz.version).toBe(2);
    expect(updated.quiz.testVersionId).not.toBe(first.quiz.testVersionId);

    const cache = await services.rpc.rpc<Record<string, unknown>>('app_daily_quiz_cache_get', {
      p_date: payload.date,
      p_paper: payload.paper,
    });
    expect(Number(cache?.revision)).toBe(2);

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
    invalidPayload.gk = [];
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

describe('daily quiz archive and paper sections', () => {
  function payloadFor(date: string, paper: string): DailyQuizPayload {
    const payload = loadSamplePayload();
    payload.date = date;
    payload.paper = paper;
    delete payload.title;
    return payload;
  }

  it('groups published quizzes into automatic sections and allows taking an older custom paper', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    const prelimsToday = payloadFor('2026-12-22', 'ASRB Prelims');
    const prelimsYesterday = payloadFor('2026-12-21', 'ASRB Prelims');
    const mains = payloadFor('2026-12-22', 'ASRB Mains');
    const ssc = payloadFor('2026-12-22', 'SSC CGL');
    remote.put(remoteRecord(prelimsToday));
    remote.put(remoteRecord(prelimsYesterday));
    remote.put(remoteRecord(mains));
    remote.put(remoteRecord(ssc));

    const sections = await services.dailyQuiz.listArchive({
      preferredPaper: 'ASRB Prelims',
      today: '2026-12-22',
    });
    expect(sections.map((section) => section.title)).toEqual([
      'ASRB Prelims',
      'ASRB Mains',
      'SSC CGL',
    ]);
    expect(sections[0]).toMatchObject({ id: 'asrb-prelims' });
    expect(sections[0]?.quizzes.map((item) => item.date)).toEqual([
      '2026-12-22',
      '2026-12-21',
    ]);
    expect(sections[0]?.quizzes.every((item) => item.isToday === (item.date === '2026-12-22'))).toBe(
      true,
    );
    expect(sections[2]?.quizzes[0]).toMatchObject({
      date: '2026-12-22',
      paper: 'SSC CGL',
      sectionId: 'ssc-cgl',
      sectionTitle: 'SSC CGL',
      title: 'SSC CGL Daily Quiz - 2026-12-22',
      isToday: true,
    });

    const loaded = await services.dailyQuiz.loadForUser(user.id, {
      date: '2026-12-22',
      paper: 'SSC CGL',
    });
    expect(loaded.status).toBe('ready');
    if (loaded.status !== 'ready') return;
    expect(loaded.quiz).toMatchObject({
      date: '2026-12-22',
      paper: 'SSC CGL',
      title: 'SSC CGL Daily Quiz - 2026-12-22',
    });
    const test = await driver.query<{ source_id: string }>(
      'select source_id from public.tests where id = $1',
      [loaded.quiz.testId],
    );
    expect(test.rows[0]?.source_id).toBe('daily-quiz-2026-12-22-ssc-cgl');

    // The same custom exam type works as the profile's target paper without an override.
    await services.auth.setTargetPaper(user.id, 'SSC CGL');
    const byDefault = await services.dailyQuiz.loadForUser(user.id, { date: '2026-12-22' });
    expect(byDefault.status).toBe('ready');
    if (byDefault.status === 'ready') {
      expect(byDefault.quiz.paper).toBe('SSC CGL');
      expect(byDefault.quiz.testId).toBe(loaded.quiz.testId);
    }

    const started = await services.exam.startOrResume(user.id, loaded.quiz.testId);
    expect(started.resumed).toBe(false);
    expect(await services.testLibrary.list(user.id)).toEqual([]);
    await driver.close();
  });

  it('accepts arbitrary paper names in the database and lists them through app_daily_quiz_list', async () => {
    const { driver, services } = await setup(new FakeDailyQuizRemote());
    const hash = 'a'.repeat(64);
    const insert = (date: string, paper: string, title: string, published = true) =>
      driver.query(
        `insert into public.daily_quizzes
           (quiz_date, paper, revision, content_hash, payload, published, uploaded_at, updated_at)
         values ($1, $2, 1, $3, $4::jsonb, $5, now(), now())`,
        [date, paper, hash, JSON.stringify({ title }), published],
      );

    await insert('2026-12-22', 'ASRB Prelims', 'ASRB Prelims Daily Quiz - 22 Dec 2026');
    await insert('2026-12-22', 'SSC CGL', 'SSC CGL Daily Quiz - 22 Dec 2026');
    await insert('2026-12-21', 'SSC CGL', 'SSC CGL Daily Quiz - 21 Dec 2026');
    await insert('2026-12-20', 'SSC CGL', 'Hidden draft', false);

    const listed = await services.rpc.rpc<Array<Record<string, unknown>>>(
      'app_daily_quiz_list',
      { p_paper: null, p_limit: 10 },
    );
    expect(listed).toHaveLength(3);
    expect(listed.map((item) => `${item.paper}|${item.date}`)).toEqual([
      'ASRB Prelims|2026-12-22',
      'SSC CGL|2026-12-22',
      'SSC CGL|2026-12-21',
    ]);
    expect(listed[0]).toMatchObject({
      title: 'ASRB Prelims Daily Quiz - 22 Dec 2026',
      revision: 1,
      testId: null,
    });

    const filtered = await services.rpc.rpc<Array<Record<string, unknown>>>(
      'app_daily_quiz_list',
      { p_paper: 'ssc cgl', p_limit: 10 },
    );
    expect(filtered.map((item) => item.date)).toEqual(['2026-12-22', '2026-12-21']);

    await expect(insert('2026-12-19', 'X', 'Too short')).rejects.toThrow();
    await driver.close();
  });

  it('loads, materializes, and runs a 60-question four-section paper', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    const payload = loadSamplePayload();
    payload.durationSeconds = 2_160;
    const extraSection = (prefix: string) =>
      Array.from({ length: 15 }, (_, index) => ({
        prompt: `${prefix} question number ${index + 1}?`,
        options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
        correctOptionIndex: index % 4,
        explanation: `${prefix} explanation ${index + 1}`,
        topic: prefix,
        difficulty: index < 2 ? ('easy' as const) : ('hard' as const),
      }));
    payload.generalAgriculture = extraSection('General Agriculture');
    payload.quantitativeAptitude = extraSection('Quantitative Aptitude');
    remote.put(remoteRecord(payload));

    const loaded = await services.dailyQuiz.loadForUser(user.id, {
      date: payload.date,
      paper: payload.paper,
    });
    expect(loaded.status).toBe('ready');
    if (loaded.status !== 'ready') return;
    expect(loaded.quiz).toMatchObject({
      totalQuestions: 60,
      totalMarks: 60,
      durationSeconds: 2_160,
    });
    expect(loaded.quiz.sections.map((section) => section.title)).toEqual([
      'General Knowledge',
      'English',
      'General Agriculture',
      'Quantitative Aptitude',
    ]);
    expect(loaded.quiz.sections.map((section) => section.questionCount)).toEqual([
      15, 15, 15, 15,
    ]);

    const started = await services.exam.startOrResume(user.id, loaded.quiz.testId);
    const opened = await services.exam.getAttempt(user.id, started.attemptId);
    expect(opened.questions).toHaveLength(60);
    const submitted = await services.exam.submit(user.id, started.attemptId, 'manual');
    expect(submitted.maxScore).toBe(60);
    expect(submitted.unansweredCount).toBe(60);
    await driver.close();
  });

  it('loads, materializes, and runs a variable-length multi-subject paper', async () => {
    const remote = new FakeDailyQuizRemote();
    const { driver, services, user } = await setup(remote);
    const sample = loadSamplePayload();
    const sourceQuestions = sample.english ?? [];
    const payload: DailyQuizPayload = {
      schemaVersion: '1.0',
      date: sample.date,
      paper: 'NET',
      durationSeconds: 600,
      sections: [
        { title: 'English Language', questions: sourceQuestions.slice(0, 4) },
        { title: 'English Literature', questions: sourceQuestions.slice(4, 7) },
      ],
    };
    remote.put(remoteRecord(payload));

    const loaded = await services.dailyQuiz.loadForUser(user.id, {
      date: payload.date,
      paper: 'NET',
    });
    expect(loaded.status).toBe('ready');
    if (loaded.status !== 'ready') return;
    expect(loaded.quiz).toMatchObject({
      paper: 'NET',
      totalQuestions: 7,
      totalMarks: 7,
      durationSeconds: 600,
    });
    expect(loaded.quiz.sections.map((section) => section.title)).toEqual([
      'English Language',
      'English Literature',
    ]);
    expect(loaded.quiz.sections.map((section) => section.questionCount)).toEqual([4, 3]);

    const started = await services.exam.startOrResume(user.id, loaded.quiz.testId);
    const opened = await services.exam.getAttempt(user.id, started.attemptId);
    expect(opened.questions).toHaveLength(7);
    expect(opened.questions.map((question) => question.prompt)).toEqual(
      sourceQuestions.slice(0, 7).map((question) => question.prompt),
    );
    const submitted = await services.exam.submit(user.id, started.attemptId, 'manual');
    expect(submitted.maxScore).toBe(7);
    expect(submitted.unansweredCount).toBe(7);
    await driver.close();
  });
});
