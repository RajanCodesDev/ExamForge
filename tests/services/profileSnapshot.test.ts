import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { createAppServices } from '@/services';
import { readSnapshotUserTests } from '@/services/profileSnapshot';
import { createMemoryDriver } from '../helpers/sqlite';
import { readSample, readSampleText } from '../helpers/samples';

describe('profile snapshot test discovery', () => {
  it('lists the tests a profile imported and preserves the stored definition', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
    const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
    await services.testLibrary.import(readSampleText('general'), alice.id);
    await services.testLibrary.import(readSampleText('technical'), bob.id);
    const aliceOnly = await services.testLibrary.list(alice.id);
    const aliceImport = aliceOnly.find((test) => test.importedByCurrentUser);
    if (!aliceImport) throw new Error('Expected Alice to have one imported test');
    await services.testLibrary.setExam(alice.id, aliceImport.id, 'ASRB Prelims');
    const bytes = await driver.exportDatabase();
    const sampleId = (readSample('general') as { id: string }).id;

    const SQL = await initSqlJs();
    const database = new SQL.Database(bytes);
    try {
      const aliceTests = readSnapshotUserTests(database, 'ALICE');
      expect(aliceTests?.ownerUsername).toBe('alice');
      expect(aliceTests?.tests).toHaveLength(1);
      const [test] = aliceTests?.tests ?? [];
      expect(test?.sourceId).toBe(sampleId);
      expect(test?.questionCount).toBeGreaterThan(0);
      expect(test?.totalMarks).toBeGreaterThan(0);
      expect(test?.version).toBeGreaterThanOrEqual(1);
      expect(test?.exam).toBe('ASRB Prelims');
      expect(JSON.parse(test!.definitionJson).id).toBe(sampleId);

      const bobTests = readSnapshotUserTests(database, 'bob');
      expect(bobTests?.ownerUsername).toBe('bob');
      expect(bobTests?.tests).toHaveLength(1);
      expect(bobTests?.tests[0]?.sourceId).not.toBe(sampleId);

      expect(readSnapshotUserTests(database, 'nobody')).toBeNull();
    } finally {
      database.close();
    }

    // Deleted profiles are not discoverable from a snapshot.
    await services.auth.deleteProfile(alice.id);
    const afterDeleteBytes = await driver.exportDatabase();
    const afterDeleteDatabase = new SQL.Database(afterDeleteBytes);
    try {
      expect(readSnapshotUserTests(afterDeleteDatabase, 'alice')).toBeNull();
    } finally {
      afterDeleteDatabase.close();
    }

    await driver.close();
  });

  it('records a second profile as an importer when the same test already exists locally', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
    const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
    const first = await services.testLibrary.import(readSampleText('general'), alice.id);
    const second = await services.testLibrary.import(readSampleText('general'), bob.id);

    expect(second.status).toBe('imported');
    expect(second.testId).toBe(first.testId);
    const bobTests = await services.testLibrary.list(bob.id);
    expect(bobTests.find((test) => test.id === first.testId)?.importedByCurrentUser).toBe(true);

    await driver.close();
  });
});
