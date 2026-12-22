import type { RpcClient } from '@/data/rpcClient';
import type { SettingsRepository } from './interfaces';

const memory = new Map<string, unknown>();

export class SupabaseSettingsRepository implements SettingsRepository {
  constructor(_rpc?: RpcClient) {}

  async get<T>(key: string): Promise<T | null> {
    if (!memory.has(key)) {
      try {
        const raw = globalThis.localStorage?.getItem(`examforge:setting:${key}`);
        if (raw) {
          const parsed = JSON.parse(raw) as T;
          memory.set(key, parsed);
          return parsed;
        }
      } catch {
        // Ignore storage errors.
      }
      return null;
    }
    return (memory.get(key) as T) ?? null;
  }

  async set(key: string, value: unknown): Promise<void> {
    memory.set(key, value);
    try {
      globalThis.localStorage?.setItem(`examforge:setting:${key}`, JSON.stringify(value));
    } catch {
      // Ignore storage errors.
    }
  }

  async remove(key: string): Promise<void> {
    memory.delete(key);
    try {
      globalThis.localStorage?.removeItem(`examforge:setting:${key}`);
    } catch {
      // Ignore storage errors.
    }
  }
}

export { SupabaseSettingsRepository as SqliteSettingsRepository };
export { SupabaseSettingsRepository as PostgresSettingsRepository };