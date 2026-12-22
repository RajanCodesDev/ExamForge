import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import { createMemoryDriver } from '../helpers/pglite';
import { readSampleText } from '../helpers/samples';

describe('shared username test discovery', () => {
  it('lists active imported tests from normalized rows without snapshots', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
    const bob = await services.auth.createProfile({ username: 'bob', pin: '' });
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), alice.id);
    await services.testLibrary.setExam(alice.id, general.testId, 'ASRB Prelims');
    await services.testLibrary.setExam(alice.id, technical.testId, 'NET English');

    const search = await services.cloudSync.searchTestsByUsername('ALICE');
    expect(search?.ownerUsername).toBe('alice');
    expect(search?.tests.map((test) => test.title).sort()).toEqual(
      ['General Knowledge Sampler', 'Technical Foundations Sampler'].sort(),
    );
    expect(search?.tests.find((test) => test.exam === 'ASRB Prelims')).toBeTruthy();

    const collection = await services.cloudSync.getUserTests('alice');
    expect(collection?.ownerUsername).toBe('alice');
    expect(collection?.invalidCount).toBe(0);
    expect(collection?.tests).toHaveLength(2);
    expect(collection?.tests.every((test) => test.definition.schemaVersion === '1.0')).toBe(true);

    const single = await services.cloudSync.getUserTest('alice', 'sample-technical');
    expect(single?.title).toBe('Technical Foundations Sampler');
    expect(single?.exam).toBe('NET English');

    // Another profile sees only tests imported by that profile.
    expect((await services.cloudSync.getUserTests('bob'))?.tests).toEqual([]);

    // Deleting from Alice's library hides the shared test.
    await services.testLibrary.deleteTest(alice.id, technical.testId);
    const afterDelete = await services.cloudSync.searchTestsByUsername('alice');
    expect(afterDelete?.tests).toHaveLength(1);
    expect(await services.cloudSync.getUserTest('alice', 'sample-technical')).toBeNull();

    // Archived tests are not shared either.
    await services.testLibrary.setArchived(alice.id, general.testId, true);
    expect((await services.cloudSync.getUserTests('alice'))?.tests).toEqual([]);

    expect(await services.cloudSync.searchTestsByUsername('nobody')).toBeNull();
    expect(await services.cloudSync.getUserTest('nobody', 'sample-general-knowledge')).toBeNull();

    await services.auth.deleteProfile(bob.id);
    await driver.close();
  });
});
