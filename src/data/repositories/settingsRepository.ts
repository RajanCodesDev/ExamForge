import type { SqlDriver } from '@/data/driver';
import type { SettingsRepository } from './interfaces';
import { nowIso } from '@/lib/id';

interface SettingRow {
  valueJson: string;
}

/**
 * Small key/value store backed by the existing `app_settings` table. Secrets never go
 * here: API keys live in the platform key store (OS encryption on desktop, device-local
 * browser storage elsewhere).
 */
export class SqliteSettingsRepository implements SettingsRepository {
  constructor(private readonly driver: SqlDriver) {}

  async get<T>(key: string): Promise<T | null> {
    const rows = await this.driver.select<SettingRow>(
      'SELECT value_json AS valueJson FROM app_settings WHERE key = ?',
      [key],
    );
    const raw = rows[0]?.valueJson;
    if (raw === undefined) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.driver.execute(
      `INSERT INTO app_settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), nowIso()],
    );
  }

  async remove(key: string): Promise<void> {
    await this.driver.execute('DELETE FROM app_settings WHERE key = ?', [key]);
  }
}
