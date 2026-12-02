import { Capacitor } from '@capacitor/core';
import type { SqlDriver } from '@/data/driver';
import { CapacitorSqliteDriver } from '@/data/sqlite/capacitorDriver';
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
  if (runtime === 'capacitor') {
    return CapacitorSqliteDriver.create();
  }
  return WebSqliteDriver.create(new IndexedDbSqlitePersistence());
}
