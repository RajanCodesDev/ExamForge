import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { createAppServices, type AppServices } from '@/services';
import { readSnapshotUserTests } from '@/services/profileSnapshot';
import type { WebSqliteDriver } from '@/data/sqlite/webDriver';
import { createMemoryDriver } from '../helpers/sqlite';
import { readSampleText } from '../helpers/samples';

async function snapshotTests(driver: WebSqliteDriver, username: string) {
  const bytes = await driver.exportDatabase();
  const SQL = await initSqlJs();
  const database = new SQL.Database(bytes);
  try {
    return readSnapshotUserTests(database, username)?.tests ?? [];
  } finally {
    database.close();
  }
}

async function setup(): Promise<{
  driver: WebSqliteDriver;
  services: AppServices;
  alice: { id: string };
  bob: { id: string };
}> {
  const driver = await createMemoryDriver();
  const services = await createAppServices(driver);
  const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
  const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
  return { driver, services, alice, bob };
}

describe('deleting a test from a profile library', () => {
  it('removes the test from the owner library and shared snapshot while keeping history', async () => {
    const { driver, services, alice } = await setup();
    const imported = await services.testLibrary.import(readSampleText('general'), alice.id);
    const attempt = await services.exam.startOrResume(alice.id, imported.testId);

    await services.testLibrary.deleteTest(alice.id, imported.testId);

    expect(await services.testLibrary.list(alice.id, { includeArchived: true })).toEqual([]);
    expect(await services.testLibrary.detail(alice.id, imported.testId)).toBeNull();
    expect(await snapshotTests(driver, 'alice')).toEqual([]);

    // Attempt data and the immutable test version stay readable.
    expect((await services.exam.getAttempt(alice.id, attempt.attemptId)).attempt.id).toBe(
      attempt.attemptId,
    );

    // Importing the same file again re-links it to the profile.
    const reimported = await services.testLibrary.import(readSampleText('general'), alice.id);
    expect(reimported.status).toBe('imported');
    expect(reimported.testId).toBe(imported.testId);
    expect((await services.testLibrary.list(alice.id)).map((test) => test.id)).toEqual([
      imported.testId,
    ]);
    expect(await snapshotTests(driver, 'alice')).toHaveLength(1);

    await driver.close();
  });

  it('keeps a copy for profiles that already imported the test', async () => {
    const { driver, services, alice, bob } = await setup();
    const ownerImport = await services.testLibrary.import(readSampleText('general'), alice.id);
    const importerImport = await services.testLibrary.import(readSampleText('general'), bob.id);
    expect(importerImport.status).toBe('imported');
    expect(importerImport.testId).toBe(ownerImport.testId);

    await services.testLibrary.deleteTest(alice.id, ownerImport.testId);

    // Alice loses it; Bob keeps it in his library, snapshot, and can still start it.
    expect(await services.testLibrary.list(alice.id, { includeArchived: true })).toEqual([]);
    expect(await snapshotTests(driver, 'alice')).toEqual([]);

    const bobLibrary = await services.testLibrary.list(bob.id);
    expect(bobLibrary).toHaveLength(1);
    expect(bobLibrary[0]?.id).toBe(ownerImport.testId);
    expect(bobLibrary[0]?.importedByCurrentUser).toBe(true);
    expect(await snapshotTests(driver, 'bob')).toHaveLength(1);
    await expect(services.exam.startOrResume(bob.id, ownerImport.testId)).resolves.toBeTruthy();

    // A profile that never imported the test cannot delete it.
    await expect(services.testLibrary.deleteTest(alice.id, ownerImport.testId)).rejects.toThrow(
      /not in your library/i,
    );

    await driver.close();
  });

  it('rejects deleting a test that is not in the profile library', async () => {
    const { driver, services, alice, bob } = await setup();
    const imported = await services.testLibrary.import(readSampleText('general'), alice.id);
    await expect(services.testLibrary.deleteTest(bob.id, imported.testId)).rejects.toThrow(
      /not in your library/i,
    );
    expect(await services.testLibrary.list(alice.id)).toHaveLength(1);

    await driver.close();
  });
});
