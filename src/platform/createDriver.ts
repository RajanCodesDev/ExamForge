import { Capacitor } from '@capacitor/core';
import type { SqlDriver } from '@/data/driver';
import { CapacitorSqliteDriver } from '@/data/sqlite/capacitorDriver';
import { ElectronSqlDriver } from '@/data/sqlite/electronDriver';
import { IndexedDbSqlitePersistence } from '@/data/sqlite/persistence';
import { WebSqliteDriver } from '@/data/sqlite/webDriver';
import { AppError } from '@/domain/errors';
import { getElectronApi } from './electronApi';

export type RuntimeTarget = 'electron' | 'capacitor' | 'web';

export function detectRuntime(): RuntimeTarget {
  if (getElectronApi()) return 'electron';
  if (Capacitor.isNativePlatform()) return 'capacitor';
  return 'web';
}

export async function createPlatformDriver(): Promise<SqlDriver> {
  const runtime = detectRuntime();
  if (runtime === 'electron') {
    const api = getElectronApi();
    if (!api) throw new Error('Electron bridge is unavailable');
    return new ElectronSqlDriver(api);
  }
  if (runtime === 'capacitor') {
    return CapacitorSqliteDriver.create();
  }
  return createWebDriver();
}

/**
 * The web driver keeps the whole SQLite image in memory and writes a new snapshot after
 * every commit. Two tabs would each hold a stale snapshot and could overwrite the other
 * tab's answers, so the Web Locks API grants database ownership to exactly one tab. The
 * lock is released automatically when that page closes or reloads.
 */
async function createWebDriver(): Promise<SqlDriver> {
  const persistence = new IndexedDbSqlitePersistence();
  if (typeof navigator === 'undefined' || !navigator.locks) {
    return WebSqliteDriver.create(persistence);
  }

  return new Promise<SqlDriver>((resolve, reject) => {
    void navigator.locks
      .request(
        'examforge-database-writer',
        { mode: 'exclusive', ifAvailable: true },
        async (lock) => {
          if (!lock) {
            reject(
              new AppError(
                'ExamForge is already open in another tab. Close the other tab before continuing so the two copies cannot overwrite each other.',
                'database_tab_conflict',
              ),
            );
            return;
          }
          try {
            const driver = await WebSqliteDriver.create(persistence);
            resolve(driver);
            // Keep the lock until this document is destroyed. The browser releases it
            // when the page unloads, so no manual cleanup can race with a new tab.
            await new Promise<void>(() => {});
          } catch (error) {
            reject(error);
          }
        },
      )
      .catch(reject);
  });
}
