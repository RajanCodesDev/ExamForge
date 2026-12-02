import initSqlJs from 'sql.js';
import { WebSqliteDriver } from '@/data/sqlite/webDriver';

/**
 * Real SQLite in memory via sql.js. The repositories and migrations run unchanged;
 * only persistence is omitted.
 */
export async function createMemoryDriver(): Promise<WebSqliteDriver> {
  const SQL = await initSqlJs();
  return WebSqliteDriver.fromDatabase(new SQL.Database());
}
