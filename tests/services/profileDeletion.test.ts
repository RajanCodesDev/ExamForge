import { describe, expect, it } from 'vitest';
import { createAppServices } from '@/services';
import { createMemoryDriver } from '../helpers/sqlite';

describe('profile deletion', () => {
  it('hides the profile, frees its username, and keeps other profiles intact', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', initials: 'AL', pin: '' });
    await services.auth.createProfile({ username: 'bob', initials: 'BO', pin: '' });

    const removed = await services.auth.deleteProfile(alice.id);
    expect(removed.username).toBe('alice');
    expect(removed.id).toBe(alice.id);

    const remaining = await services.auth.listProfiles();
    expect(remaining.map((profile) => profile.username)).toEqual(['bob']);

    await expect(services.auth.unlock(alice.id)).rejects.toThrow();
    expect(await services.auth.getUser(alice.id)).toBeNull();

    // The username can be reused after deletion.
    const recreated = await services.auth.createProfile({ username: 'alice', initials: 'AL', pin: '' });
    expect(recreated.id).not.toBe(alice.id);
    expect((await services.auth.listProfiles()).map((profile) => profile.username)).toEqual(['bob', 'alice']);

    // Deleting a missing profile fails cleanly.
    await expect(services.auth.deleteProfile(alice.id)).rejects.toThrow();

    await driver.close();
  });

  it('frees the email of a deleted password account', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    await services.auth.register({
      username: 'carol',
      email: 'carol@example.com',
      password: 'CarolPass1!',
      confirmPassword: 'CarolPass1!',
    });
    const carol = (await services.auth.listProfiles()).find((profile) => profile.username === 'carol')!;
    await services.auth.deleteProfile(carol.id);

    const again = await services.auth.register({
      username: 'carol',
      email: 'carol@example.com',
      password: 'CarolPass1!',
      confirmPassword: 'CarolPass1!',
    });
    expect(again.username).toBe('carol');

    await driver.close();
  });
});
