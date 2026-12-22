import { PgliteMemoryDriver } from '@/data/pglite/memoryDriver';
import schemaSql from '../../supabase/migrations/20261223_supabase_schema.sql?raw';
import rpcSql from '../../supabase/migrations/20261224_supabase_rpc.sql?raw';

export async function createPgliteDatabase() {
  const db = new PgliteMemoryDriver();
  await db.exec(`create role anon; create role authenticated; create schema if not exists auth; create or replace function auth.uid() returns text language sql as $$ select current_setting('request.jwt.claim.sub', true) $$;`);
  await db.exec(schemaSql);
  await db.exec(rpcSql);
  // Ensure attempt/leaderboard/daily quiz RPCs are loaded from the same migration file.
  return db;
}

export async function createMemoryDriver() {
  return createPgliteDatabase();
}

export { createMemoryDriver as createMemoryPostgresDriver };
export { PgliteMemoryDriver } from '@/data/pglite/memoryDriver';