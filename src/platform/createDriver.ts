import { Capacitor } from '@capacitor/core';
import type { SqlDriver } from '@/data/driver';
import { ElectronSqlDriver } from '@/data/sqlite/electronDriver';
import { IndexedDbSqlitePersistence } from '@/data/sqlite/persistence';
import { WebSqliteDriver } from '@/data/sqlite/webDriver';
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
  // Android and the web/PWA share the same sql.js + IndexedDB database engine, so both
  // use the same cloud profile snapshots (the global database) and backup code paths.
  // Android no longer bundles a separate native SQLite database.
  return createWebDriver();
}

/**
 * The web driver keeps the whole SQLite image in memory and writes a new snapshot
 * after every commit. Multiple tabs can now open the app; each owns its own in-memory
 * copy and persists to the shared IndexedDB origin store.
 *
 * A module-level cache keeps acquisition safe under React StrictMode's double effect:
 * the remount reuses the in-flight promise instead of creating a second driver (which
 * would run migrations twice).
 */
let webDriverPromise: Promise<SqlDriver> | null = null;
let webDriverInstance: SqlDriver | null = null;

function resetWebDriverCache(): void {
  webDriverInstance = null;
  webDriverPromise = null;
}

async function createWebDriver(): Promise<SqlDriver> {
  const persistence = new IndexedDbSqlitePersistence();

  if (webDriverInstance) return webDriverInstance;
  if (webDriverPromise) return webDriverPromise;

  webDriverPromise = (async () => {
    const underlying = await WebSqliteDriver.create(persistence);
    const wrapped: SqlDriver = {
      kind: underlying.kind,
      execute: underlying.execute.bind(underlying),
      select: underlying.select.bind(underlying),
      transaction: underlying.transaction.bind(underlying),
      exportDatabase: underlying.exportDatabase.bind(underlying),
      restoreDatabase: underlying.restoreDatabase?.bind(underlying),
      close: async () => {
        await underlying.close();
        resetWebDriverCache();
      },
    };
    webDriverInstance = wrapped;
    return wrapped;
  })();

  try {
    return await webDriverPromise;
  } catch (error) {
    webDriverPromise = null;
    throw error;
  }
}
