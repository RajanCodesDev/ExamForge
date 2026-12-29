import { PgliteMemoryDriver } from '@/data/pglite/memoryDriver';
import dailyQuizzesSql from '../../supabase/migrations/20261222_create_daily_quizzes.sql?raw';
import schemaSql from '../../supabase/migrations/20261223_supabase_schema.sql?raw';
import dailyQuizPapersSql from '../../supabase/migrations/20261230_daily_quiz_papers.sql?raw';
import rpcSql from '../../supabase/migrations/20261224_supabase_rpc.sql?raw';
import sharedSql from '../../supabase/migrations/20261225_shared_tests.sql?raw';
import catalogSql from '../../supabase/migrations/20261226_exam_catalog.sql?raw';
import adminSql from '../../supabase/migrations/20261227_admin_accounts.sql?raw';
import adminCatalogSql from '../../supabase/migrations/20261228_admin_catalog.sql?raw';
import adminDeleteBulkSql from '../../supabase/migrations/20261229_admin_delete_bulk_publish.sql?raw';
import examTypeTargetsSql from '../../supabase/migrations/20261231_exam_type_targets.sql?raw';
import adminDeleteSectionSql from '../../supabase/migrations/20261232_admin_delete_exam_section.sql?raw';

export async function createPgliteDatabase() {
  const db = new PgliteMemoryDriver();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema if not exists auth; create or replace function auth.uid() returns text language sql as $$ select current_setting('request.jwt.claim.sub', true) $$;`);
  await db.exec(schemaSql);
  await db.exec(dailyQuizzesSql);
  await db.exec(dailyQuizPapersSql);
  await db.exec(rpcSql);
  await db.exec(sharedSql);
  await db.exec(catalogSql);
  await db.exec(adminSql);
  await db.exec(adminCatalogSql);
  await db.exec(adminDeleteBulkSql);
  await db.exec(examTypeTargetsSql);
  await db.exec(adminDeleteSectionSql);
  return db;
}

export async function createMemoryDriver() {
  return createPgliteDatabase();
}

export { createMemoryDriver as createMemoryPostgresDriver };
export { PgliteMemoryDriver } from '@/data/pglite/memoryDriver';