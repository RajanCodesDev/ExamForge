-- Bootstrap the primary ExamForge administrator.
-- Run once in the Supabase SQL Editor after 20261227_admin_accounts.sql.
-- This is intentionally outside the ordered migrations because it references a
-- specific project account.

update public.profiles
set role = 'admin',
    is_primary_admin = true,
    updated_at = now()::text
where lower(username) = 'shivendra'
  and is_deleted = false;

select id, username, role, is_primary_admin, target_paper
from public.profiles
where lower(username) = 'shivendra'
  and is_deleted = false;
