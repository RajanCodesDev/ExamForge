import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SqlDriver } from '@/data/driver';
import { CloudSyncService } from '@/services/cloudSyncService';
import { createAppServices } from '@/services';
import { createMemoryDriver } from '../helpers/sqlite';
import { readSample, readSampleText } from '../helpers/samples';

interface Gate {
  started: Promise<void>;
  wait: Promise<void>;
  markStarted: () => void;
  release: () => void;
}

function createGate(): Gate {
  let release!: () => void;
  let markStarted!: () => void;
  return {
    started: new Promise<void>((resolve) => {
      markStarted = resolve;
    }),
    wait: new Promise<void>((resolve) => {
      release = resolve;
    }),
    markStarted: () => markStarted(),
    release: () => release(),
  };
}

const state = vi.hoisted(() => ({
  rows: new Map<string, { snapshot: string; updated_at: string }>(),
  events: [] as string[],
  activeUsername: null as string | null,
  upsertGate: null as Gate | null,
  deleteGate: null as Gate | null,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, username: string) => ({
          maybeSingle: async () => {
            const row = state.rows.get(username);
            return { data: row ? { ...row } : null, error: null };
          },
        }),
      }),
      upsert: async (row: { username: string; snapshot: string; updated_at: string }) => {
        state.events.push(`upsert:start:${row.username}`);
        if (state.upsertGate) {
          const gate = state.upsertGate;
          gate.markStarted();
          await gate.wait;
        }
        state.rows.set(row.username, { snapshot: row.snapshot, updated_at: row.updated_at });
        state.events.push(`upsert:end:${row.username}`);
        return { error: null };
      },
      delete: () => ({
        eq: async (_column: string, username: string) => {
          state.events.push(`delete:start:${username}`);
          if (state.deleteGate) {
            const gate = state.deleteGate;
            gate.markStarted();
            await gate.wait;
          }
          state.rows.delete(username);
          state.events.push(`delete:end:${username}`);
          return { error: null };
        },
      }),
    }),
  }),
}));

function fakeDriver(snapshot: string): SqlDriver {
  return {
    kind: 'memory',
    execute: async () => ({ changes: 0, lastInsertRowid: null }),
    transaction: async () => [],
    select: (async (_sql, params) => {
      const key = typeof params?.[0] === 'string' ? params[0].toLowerCase() : '';
      return state.activeUsername?.toLowerCase() === key ? [{ found: 1 }] : [];
    }) as SqlDriver['select'],
    exportDatabase: async () => new TextEncoder().encode(snapshot),
    close: async () => undefined,
  };
}

beforeEach(() => {
  state.rows.clear();
  state.events.length = 0;
  state.activeUsername = null;
  state.upsertGate = null;
  state.deleteGate = null;
});

describe('cloud snapshot push/delete coordination', () => {
  it('deletes after an in-flight upload finishes so a deleted profile is not revived', async () => {
    const service = new CloudSyncService();
    state.activeUsername = 'alice';
    const gate = createGate();
    state.upsertGate = gate;

    const push = service.pushProfileSnapshot('Alice', fakeDriver('v1'));
    await gate.started;

    // The profile is soft-deleted locally while its upload is still on the wire.
    state.activeUsername = null;
    const remove = service.deleteProfileSnapshot('alice');
    await Promise.resolve();
    expect(state.events).toEqual(['upsert:start:alice']);

    gate.release();
    await Promise.all([push, remove]);

    expect(state.events).toEqual([
      'upsert:start:alice',
      'upsert:end:alice',
      'delete:start:alice',
      'delete:end:alice',
    ]);
    expect(state.rows.has('alice')).toBe(false);
  });

  it('drops pushes for a deleted profile that arrive while cleanup is still running', async () => {
    const service = new CloudSyncService();
    state.activeUsername = 'alice';
    await service.pushProfileSnapshot('alice', fakeDriver('v1'));

    state.activeUsername = null;
    const gate = createGate();
    state.deleteGate = gate;
    const remove = service.deleteProfileSnapshot('alice');
    await gate.started;

    const latePush = service.pushProfileSnapshot('alice', fakeDriver('v2'));
    await Promise.resolve();
    expect(state.events.filter((event) => event.startsWith('upsert:'))).toHaveLength(2);

    gate.release();
    await remove;
    expect(await latePush).toBe(false);
    expect(state.rows.has('alice')).toBe(false);
  });

  it('allows a re-created profile with the same username to upload again', async () => {
    const service = new CloudSyncService();
    state.activeUsername = 'alice';
    await service.pushProfileSnapshot('alice', fakeDriver('v1'));

    state.activeUsername = null;
    await service.deleteProfileSnapshot('alice');
    expect(state.rows.has('alice')).toBe(false);

    state.activeUsername = 'alice';
    expect(await service.pushProfileSnapshot('alice', fakeDriver('v2'))).toBe(true);
    expect(state.rows.has('alice')).toBe(true);
  });

  it('reads all shared definitions and exam labels from one snapshot for import-all', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const alice = await services.auth.createProfile({ username: 'alice', pin: '' });
    const general = await services.testLibrary.import(readSampleText('general'), alice.id);
    const technical = await services.testLibrary.import(readSampleText('technical'), alice.id);
    await services.testLibrary.setExam(alice.id, general.testId, 'ASRB Prelims');
    await services.testLibrary.setExam(alice.id, technical.testId, 'NET English');

    const bytes = await driver.exportDatabase();
    state.rows.set('alice', {
      snapshot: Buffer.from(bytes).toString('base64'),
      updated_at: new Date().toISOString(),
    });

    const service = new CloudSyncService();
    const generalSourceId = (readSample('general') as { id: string }).id;
    const search = await service.searchTestsByUsername('ALICE');
    expect(search?.tests).toHaveLength(2);
    expect(search?.tests.find((test) => test.id === generalSourceId)?.exam).toBe('ASRB Prelims');

    const collection = await service.getUserTests('alice');
    expect(collection?.ownerUsername).toBe('alice');
    expect(collection?.invalidCount).toBe(0);
    expect(collection?.tests).toHaveLength(2);
    const sharedGeneral = collection?.tests.find((test) => test.id === generalSourceId);
    expect(sharedGeneral?.exam).toBe('ASRB Prelims');
    expect(sharedGeneral?.definition.id).toBe(generalSourceId);
    expect(sharedGeneral?.definition.sections.length).toBeGreaterThan(0);

    await driver.close();
  });
});
