import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import {
  testDefinitionSchema,
  type ExamCategory,
  type TestDefinition,
} from '@/domain/test/schema';
import { createMemoryDriver } from '../helpers/pglite';
import { readSample, readSampleText } from '../helpers/samples';

function validSample(name: 'general' | 'technical'): TestDefinition {
  const result = testDefinitionSchema.safeParse(readSample(name));
  if (!result.success) {
    throw new Error(`${name} sample is not valid: ${result.error.issues[0]?.message ?? 'unknown'}`);
  }
  return structuredClone(result.data);
}

async function setup() {
  const driver = await createMemoryDriver();
  const services = await createAppServices(driver);
  const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
  const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
  return { driver, services, alice, bob };
}

describe('importing all tests from a shared profile', () => {
  it('skips tests already in the library and imports the rest once with exam labels', async () => {
    const { driver, services, alice, bob } = await setup();
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), alice.id);
    await services.testLibrary.setExam(alice.id, general.testId, 'ASRB Prelims');
    await services.testLibrary.setExam(alice.id, technical.testId, 'NET English');
    // Bob already has the general sample before import-all runs.
    await services.testLibrary.import(readSampleText('general'), bob.id);

    const items = [
      { definition: validSample('general'), exam: 'ASRB Prelims' as ExamCategory },
      { definition: validSample('technical'), exam: 'NET English' as ExamCategory },
    ];
    const first = await services.testLibrary.importMany(items, bob.id);
    expect(first).toMatchObject({
      imported: 1,
      skipped: 1,
      failed: 0,
      renamed: 0,
      importedTestIds: [technical.testId],
    });
    expect(first.errors).toEqual([]);

    const bobTests = await services.testLibrary.list(bob.id, { includeArchived: true });
    expect(bobTests.map((test) => test.id).sort()).toEqual([general.testId, technical.testId].sort());
    expect(bobTests.find((test) => test.id === technical.testId)?.exam).toBe('NET English');
    expect(bobTests.filter((test) => test.importedByCurrentUser)).toHaveLength(2);

    // version count not checked directly

    // Repeating the import-all (even with a newer definition of an owned test) never
    // duplicates or upgrades tests the profile already imported.
    const changedGeneral = validSample('general');
    changedGeneral.version = 2;
    changedGeneral.title = 'Changed General Version Two';
    const repeated = await services.testLibrary.importMany(
      [
        { definition: changedGeneral, exam: 'ASRB Prelims' },
        { definition: validSample('technical'), exam: 'NET English' },
      ],
      bob.id,
    );
    expect(repeated).toMatchObject({ imported: 0, skipped: 2, failed: 0 });
    expect(repeated.skippedTestIds.sort()).toEqual([general.testId, technical.testId].sort());
    // version count not checked directly

    await driver.close();
  });

  it('assigns a unique local test id when another profile owns the shared source id', async () => {
    const { driver, services, alice, bob } = await setup();
    const aliceImport = await services.testLibrary.import(readSampleText('general'), alice.id);
    const aliceOriginal = validSample('general');

    const conflicting = validSample('general');
    conflicting.title = 'Conflicting General Paper';
    const firstQuestion = conflicting.sections[0]?.questions[0];
    if (firstQuestion) firstQuestion.prompt = 'An alternate first prompt for the same source id.';

    const first = await services.testLibrary.importMany(
      [{ definition: conflicting, exam: 'ASRB Mains' }],
      bob.id,
    );
    expect(first).toMatchObject({ imported: 1, skipped: 0, failed: 0, renamed: 1 });
    expect(first.errors).toEqual([]);

    const bobTests = (await services.testLibrary.list(bob.id)).filter(
      (test) => test.importedByCurrentUser,
    );
    expect(bobTests).toHaveLength(1);
    const imported = bobTests[0];
    expect(imported).toBeDefined();
    expect(imported!.id).not.toBe(aliceImport.testId);
    expect(imported!.sourceId).not.toBe(conflicting.id);
    expect(imported!.sourceId).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
    expect(imported!.sourceId.length).toBeLessThanOrEqual(80);
    expect(imported!.title).toBe('Conflicting General Paper');
    expect(imported!.exam).toBe('ASRB Mains');

    const detail = await services.testLibrary.detail(bob.id, imported!.id);
    expect(detail?.versions[0]?.definition.id).toBe(imported!.sourceId);

    // Alice's original test is preserved unchanged.
    const aliceTests = (await services.testLibrary.list(alice.id)).filter(
      (test) => test.importedByCurrentUser,
    );
    expect(aliceTests).toHaveLength(1);
    expect(aliceTests[0]?.id).toBe(aliceImport.testId);
    expect(aliceTests[0]?.title).toBe(aliceOriginal.title);

    // The deterministic conflict id makes a repeat import-all skip instead of duplicating.
    const repeated = await services.testLibrary.importMany(
      [{ definition: conflicting, exam: 'ASRB Mains' }],
      bob.id,
    );
    expect(repeated).toMatchObject({ imported: 0, skipped: 1, failed: 0 });
    expect(
      (await services.testLibrary.list(bob.id)).filter((test) => test.importedByCurrentUser),
    ).toHaveLength(1);

    // global test rows not checked directly

    await driver.close();
  });
});

describe('exam sections and bulk deletion', () => {
  it('assigns and filters exams, then deletes selected tests while preserving attempts', async () => {
    const { driver, services, alice, bob } = await setup();
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), alice.id);

    await services.testLibrary.setExam(alice.id, general.testId, 'ASRB Prelims');
    await services.testLibrary.setExam(alice.id, technical.testId, 'ASRB Mains');
    expect((await services.testLibrary.list(alice.id, { exam: 'ASRB Prelims' })).map((t) => t.id)).toEqual([
      general.testId,
    ]);
    expect((await services.testLibrary.list(alice.id, { exam: 'NET English' }))).toHaveLength(0);

    await services.testLibrary.setExam(alice.id, technical.testId, null);
    expect((await services.testLibrary.detail(alice.id, technical.testId))?.exam).toBeNull();
    await expect(
      services.testLibrary.setExam(alice.id, technical.testId, 'Unknown' as ExamCategory),
    ).rejects.toThrow(/supported exam section/i);
    await expect(
      services.testLibrary.setExam(bob.id, general.testId, 'ASRB Prelims'),
    ).rejects.toThrow(/not in your library/i);

    const attempt = await services.exam.startOrResume(alice.id, general.testId);
    const deleted = await services.testLibrary.deleteTests(alice.id, [
      general.testId,
      technical.testId,
      general.testId,
    ]);
    expect(deleted).toBe(2);
    expect(await services.testLibrary.list(alice.id, { includeArchived: true })).toEqual([]);
    expect((await services.exam.getAttempt(alice.id, attempt.attemptId)).attempt.id).toBe(
      attempt.attemptId,
    );
    expect(await services.testLibrary.deleteTests(alice.id, [])).toBe(0);

    // Every selected id is validated before any tombstone is written.
    await services.testLibrary.import(readSampleText('general'), alice.id);
    await services.testLibrary.import(readSampleText('technical'), alice.id);
    const beforeInvalid = await services.testLibrary.list(alice.id);
    expect(beforeInvalid).toHaveLength(2);
    await expect(
      services.testLibrary.deleteTests(alice.id, [beforeInvalid[0]!.id, 'missing-test']),
    ).rejects.toThrow(/not in your library/i);
    expect(await services.testLibrary.list(alice.id)).toHaveLength(2);
    await expect(services.testLibrary.deleteTests(bob.id, [beforeInvalid[0]!.id])).rejects.toThrow(
      /not in your library/i,
    );

    await driver.close();
  });
});

describe('importing an existing shared version into another profile', () => {
  it('links the shared version, then treats a repeat import as a no-op', async () => {
    const { driver, services, alice, bob } = await setup();
    const text = readSampleText('general');
    const aliceImport = await services.testLibrary.import(text, alice.id);

    const bobInspect = await services.testLibrary.inspect(text, bob.id);
    expect(bobInspect.ok).toBe(true);
    expect(bobInspect.existingImport).toMatchObject({
      identical: true,
      importedByCurrentUser: false,
    });
    expect(await services.testLibrary.list(bob.id)).toHaveLength(1);
    expect((await services.testLibrary.list(bob.id))[0]?.importedByCurrentUser).toBe(false);

    const bobImport = await services.testLibrary.import(text, bob.id);
    expect(bobImport.status).toBe('imported');
    expect(bobImport.testId).toBe(aliceImport.testId);
    expect(
      (await services.testLibrary.list(bob.id))
        .filter((test) => test.importedByCurrentUser)
        .map((test) => test.id),
    ).toEqual([aliceImport.testId]);
    expect((await services.testLibrary.list(bob.id))[0]?.importedByCurrentUser).toBe(true);

    const linkedInspect = await services.testLibrary.inspect(text, bob.id);
    expect(linkedInspect.existingImport).toMatchObject({
      identical: true,
      importedByCurrentUser: true,
    });
    const repeat = await services.testLibrary.import(text, bob.id);
    expect(repeat.status).toBe('noop');

    // version count not checked directly
    expect((await services.testLibrary.list(alice.id)).map((test) => test.id)).toEqual([
      aliceImport.testId,
    ]);

    // Deleting the profile's link and importing again clears the tombstone for this profile.
    await services.testLibrary.deleteTests(bob.id, [aliceImport.testId]);
    expect(await services.testLibrary.detail(bob.id, aliceImport.testId)).toBeNull();
    const restored = await services.testLibrary.import(text, bob.id);
    expect(restored.status).toBe('imported');
    expect(
      (await services.testLibrary.list(bob.id))
        .filter((test) => test.importedByCurrentUser)
        .map((test) => test.id),
    ).toEqual([aliceImport.testId]);

    await driver.close();
  });
});

describe('dashboard library count', () => {
  it('counts only active tests imported by the current profile', async () => {
    const { driver, services, alice, bob } = await setup();
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    await services.testLibrary.import(readSampleText('technical'), bob.id);

    expect((await services.analytics.dashboard(alice.id)).testCount).toBe(1);
    expect((await services.analytics.analytics(alice.id)).tests.map((test) => test.id)).toEqual([
      general.testId,
    ]);

    await services.testLibrary.setArchived(alice.id, general.testId, true);
    expect((await services.analytics.dashboard(alice.id)).testCount).toBe(0);

    await driver.close();
  });
});
