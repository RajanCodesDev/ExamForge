import { beforeEach, describe, expect, it } from 'vitest';
import { SqliteTestRepository } from '@/data/repositories/testRepository';
import { createAppServices, type AppServices } from '@/services';
import type { WebSqliteDriver } from '@/data/sqlite/webDriver';
import { testDefinitionSchema, type TestDefinition } from '@/domain/test/schema';
import type { User } from '@/domain/entities';
import { createMemoryDriver } from '../helpers/sqlite';
import { readSample, readSampleText } from '../helpers/samples';

interface ImportCounts {
  tests: number;
  versions: number;
  sections: number;
  questions: number;
  imports: number;
}

let driver: WebSqliteDriver;
let services: AppServices;
let admin: User;
let other: User;

function validSample(name: 'general' | 'technical'): TestDefinition {
  const result = testDefinitionSchema.safeParse(readSample(name));
  if (!result.success) {
    throw new Error(`${name} sample is not valid: ${result.error.issues[0]?.message ?? 'unknown'}`);
  }
  return structuredClone(result.data);
}

async function counts(): Promise<ImportCounts> {
  const rows = await driver.select<ImportCounts>(
    `SELECT
       (SELECT COUNT(*) FROM tests) AS tests,
       (SELECT COUNT(*) FROM test_versions) AS versions,
       (SELECT COUNT(*) FROM test_sections) AS sections,
       (SELECT COUNT(*) FROM questions) AS questions,
       (SELECT COUNT(*) FROM test_imports) AS imports`,
  );
  const row = rows[0];
  if (!row) throw new Error('Count query returned no row');
  return row;
}

beforeEach(async () => {
  driver = await createMemoryDriver();
  services = await createAppServices(driver);
  admin = await services.auth.register({
    username: 'import.admin',
    email: 'import.admin@example.com',
    password: 'ImportPass1!',
    confirmPassword: 'ImportPass1!',
  });
  other = await services.auth.register({
    username: 'import.other',
    email: 'import.other@example.com',
    password: 'ImportPass1!',
    confirmPassword: 'ImportPass1!',
  });
});

describe('test import validation and atomicity', () => {
  it('reports syntax and semantic errors without writing any rows', async () => {
    expect(await counts()).toEqual({
      tests: 0,
      versions: 0,
      sections: 0,
      questions: 0,
      imports: 0,
    });

    const syntax = await services.testLibrary.inspect('{ not json');
    expect(syntax.ok).toBe(false);
    if (!syntax.ok) expect(syntax.errors[0]?.path).toBe('(json)');
    await expect(services.testLibrary.import('{ not json', admin.id)).rejects.toThrow();

    const duplicate = validSample('general');
    const question = duplicate.sections[0]?.questions[0];
    expect(question?.type).toBe('single_choice');
    if (question?.type === 'single_choice') {
      const [first, second] = question.options;
      if (first && second) second.id = first.id;
    }
    const semantic = await services.testLibrary.inspect(JSON.stringify(duplicate));
    expect(semantic.ok).toBe(false);
    await expect(services.testLibrary.import(JSON.stringify(duplicate), admin.id)).rejects.toThrow();

    expect(await counts()).toEqual({
      tests: 0,
      versions: 0,
      sections: 0,
      questions: 0,
      imports: 0,
    });
  });

  it('rolls back the whole transaction when a later insert fails', async () => {
    const definition = validSample('general');
    definition.id = 'rollback-test';
    definition.title = 'Rollback Test';

    const before = await counts();
    const inspected = await services.testLibrary.inspect(JSON.stringify(definition));
    if (!inspected.ok || !inspected.preview) throw new Error('Expected a valid preview');
    // Exercise the repository transaction directly so the failure is a genuine foreign
    // key violation (missing importer), not a service-level authorization rejection.
    const repository = new SqliteTestRepository(driver);
    await expect(
      repository.importDefinition({
        definition: inspected.preview.definition,
        contentHash: inspected.preview.contentHash,
        importedBy: 'missing-user-id',
        warnings: [],
        createdAt: new Date().toISOString(),
      }),
    ).rejects.toThrow(/foreign key/i);
    expect(await counts()).toEqual(before);

    const rows = await driver.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM tests WHERE source_id = ?',
      ['rollback-test'],
    );
    expect(rows[0]?.count).toBe(0);
  });
});

describe('versioned test import', () => {
  it('imports v1, preserves its snapshot, and appends a changed v2 without rewriting history', async () => {
    const v1 = validSample('general');
    const firstPrompt = v1.sections[0]?.questions[0]?.prompt;
    expect(firstPrompt).toBeTruthy();

    const imported = await services.testLibrary.import(readSampleText('general'), admin.id);
    expect(imported.status).toBe('imported');
    expect(imported.version).toBe(1);

    const initial = await services.testLibrary.detail(admin.id, imported.testId);
    expect(initial?.latestVersion).toBe(1);
    expect(initial?.versions).toHaveLength(1);
    expect(initial?.versions[0]?.contentHash).toMatch(/^[a-f0-9]{64}$/);

    const started = await services.exam.startOrResume(admin.id, imported.testId);
    const beforeUpdate = await services.exam.getAttempt(admin.id, started.attemptId);
    expect(beforeUpdate.questions[0]?.prompt).toBe(firstPrompt);

    const noop = await services.testLibrary.import(readSampleText('general'), admin.id);
    expect(noop.status).toBe('noop');
    expect(noop.testId).toBe(imported.testId);

    const sameVersion = { ...validSample('general'), title: 'Changed without a version bump' };
    await expect(
      services.testLibrary.import(JSON.stringify(sameVersion), admin.id),
    ).rejects.toThrow(/already exists with different content/i);
    expect((await services.testLibrary.detail(admin.id, imported.testId))?.versions).toHaveLength(1);

    const v2 = validSample('general');
    v2.version = 2;
    v2.title = 'General Knowledge Sampler (v2)';
    const revisedFirst = v2.sections[0]?.questions[0];
    if (revisedFirst) revisedFirst.prompt = 'A revised prompt for version two.';

    const updated = await services.testLibrary.import(JSON.stringify(v2), admin.id);
    expect(updated.status).toBe('imported');
    expect(updated.version).toBe(2);
    expect(updated.testId).toBe(imported.testId);

    const detail = await services.testLibrary.detail(admin.id, imported.testId);
    expect(detail?.latestVersion).toBe(2);
    expect(detail?.versions).toHaveLength(2);
    expect(detail?.versions.map((version) => version.version)).toEqual([2, 1]);
    const storedV1 = detail?.versions.find((version) => version.version === 1);
    const storedV2 = detail?.versions.find((version) => version.version === 2);
    expect(storedV1?.definition.title).toBe(v1.title);
    expect(storedV1?.definition.sections[0]?.questions[0]?.prompt).toBe(firstPrompt);
    expect(storedV2?.definition.title).toBe(v2.title);
    expect(storedV1?.contentHash).not.toBe(storedV2?.contentHash);

    const attemptRows = await driver.select<{ version: number }>(
      `SELECT v.version AS version
       FROM test_attempts a
       JOIN test_versions v ON v.id = a.test_version_id
       WHERE a.id = ?`,
      [started.attemptId],
    );
    expect(attemptRows[0]?.version).toBe(1);

    const afterUpdate = await services.exam.getAttempt(admin.id, started.attemptId);
    expect(afterUpdate.questions[0]?.prompt).toBe(firstPrompt);

    const history = await services.testLibrary.imports(admin.id);
    expect(history.filter((record) => record.testId === imported.testId)).toHaveLength(2);

    const repeated = await services.testLibrary.import(JSON.stringify(v2), admin.id);
    expect(repeated.status).toBe('noop');
    expect((await services.testLibrary.detail(admin.id, imported.testId))?.versions).toHaveLength(2);

    const unchangedNewVersion = { ...v2, version: 3 };
    await expect(
      services.testLibrary.import(JSON.stringify(unchangedNewVersion), admin.id),
    ).rejects.toThrow(/already imported as version 2/i);
    expect((await services.testLibrary.detail(admin.id, imported.testId))?.versions).toHaveLength(2);
  });
});

describe('test library filters and archive', () => {
  it('marks which tests were imported by the current profile', async () => {
    const general = await services.testLibrary.import(readSampleText('general'), admin.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), other.id);

    const adminList = await services.testLibrary.list(admin.id);
    expect(adminList).toHaveLength(2);
    expect(adminList.find((t) => t.id === general.testId)?.importedByCurrentUser).toBe(true);
    expect(adminList.find((t) => t.id === technical.testId)?.importedByCurrentUser).toBe(false);

    const otherList = await services.testLibrary.list(other.id);
    expect(otherList.find((t) => t.id === general.testId)?.importedByCurrentUser).toBe(false);
    expect(otherList.find((t) => t.id === technical.testId)?.importedByCurrentUser).toBe(true);
  });

  it('filters by search, category, subject, difficulty, and archived state', async () => {
    const general = await services.testLibrary.import(readSampleText('general'), admin.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), admin.id);

    expect(await services.testLibrary.list(admin.id)).toHaveLength(2);

    const bySearch = await services.testLibrary.list(admin.id, { search: 'Technical' });
    expect(bySearch.map((test) => test.id)).toEqual([technical.testId]);

    const byCategory = await services.testLibrary.list(admin.id, { category: 'Practice' });
    expect(byCategory).toHaveLength(2);

    const bySubject = await services.testLibrary.list(admin.id, { subject: 'General Knowledge' });
    expect(bySubject.map((test) => test.id)).toEqual([general.testId]);

    const easy = await services.testLibrary.list(admin.id, { difficulty: 'easy' });
    expect(easy.map((test) => test.id)).toEqual([general.testId]);
    expect(await services.testLibrary.list(admin.id, { difficulty: 'hard' })).toHaveLength(0);

    const subjects = await services.testLibrary.subjects();
    expect(subjects).toContain('General Knowledge');
    expect(subjects).toContain('Computer Science');

    await services.testLibrary.setArchived(admin.id, technical.testId, true);
    expect(await services.testLibrary.list(admin.id)).toHaveLength(1);
    const archived = await services.testLibrary.list(admin.id, { includeArchived: true });
    expect(archived).toHaveLength(2);
    expect(archived.find((test) => test.id === technical.testId)?.archivedAt).toBeTruthy();
    expect(await services.testLibrary.subjects()).not.toContain('Computer Science');

    await services.testLibrary.setArchived(admin.id, technical.testId, false);
    expect(await services.testLibrary.list(admin.id)).toHaveLength(2);

    const imports = await services.testLibrary.imports(admin.id);
    expect(imports).toHaveLength(2);
    for (const record of imports) {
      expect(record.version).toBe(1);
      expect(record.contentHash).toMatch(/^[a-f0-9]{64}$/);
    }
  });
});


