-- Admin accounts, role management, and audit log.
--
-- The primary admin is the bootstrap administrator (shivendra). It cannot be
-- demoted or deleted through the application. Other admins can be promoted or
-- demoted by any admin. Identity checks currently use the application profile
-- session; the Supabase Auth migration will replace p_actor_id with auth.uid().

alter table public.profiles
  add column if not exists is_primary_admin boolean not null default false;

create unique index if not exists idx_profiles_one_primary_admin
  on public.profiles ((is_primary_admin))
  where is_primary_admin = true and is_deleted = false;

create table if not exists public.admin_audit_log (
  id text primary key default gen_random_uuid()::text,
  actor_profile_id text not null references public.profiles (id) on delete restrict,
  target_profile_id text references public.profiles (id) on delete set null,
  action text not null,
  old_role text,
  new_role text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_created
  on public.admin_audit_log (created_at desc);
create index if not exists idx_admin_audit_actor
  on public.admin_audit_log (actor_profile_id, created_at desc);
create index if not exists idx_admin_audit_target
  on public.admin_audit_log (target_profile_id, created_at desc);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from anon, authenticated;

create or replace function public.app_admin_actor_is_admin(p_actor_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = p_actor_id
      and role = 'admin'
      and is_deleted = false
  );
$$;

create or replace function public.app_admin_list_profiles(
  p_actor_id text,
  p_search text default null,
  p_role text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_search text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_role is not null and p_role not in ('', 'all', 'admin', 'student') then
    raise exception 'Invalid role filter';
  end if;

  select count(*)::integer
  into v_total
  from public.profiles pr
  where pr.is_deleted = false
    and (v_search is null
      or pr.username ilike ('%' || v_search || '%')
      or pr.email ilike ('%' || v_search || '%'))
    and (p_role is null or p_role = '' or p_role = 'all' or pr.role = p_role);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pr.id,
    'username', pr.username,
    'email', pr.email,
    'role', pr.role,
    'isPrimaryAdmin', pr.is_primary_admin,
    'isPasswordless', pr.is_passwordless,
    'hasPin', c.pin_hash is not null,
    'targetPaper', pr.target_paper,
    'createdAt', pr.created_at,
    'updatedAt', pr.updated_at
  ) order by pr.created_at asc, pr.id asc), '[]'::jsonb)
  into v_items
  from (
    select pr.*
    from public.profiles pr
    where pr.is_deleted = false
      and (v_search is null
        or pr.username ilike ('%' || v_search || '%')
        or pr.email ilike ('%' || v_search || '%'))
      and (p_role is null or p_role = '' or p_role = 'all' or pr.role = p_role)
    order by pr.created_at asc, pr.id asc
    limit v_limit
    offset v_offset
  ) pr
  left join public.profile_credentials c on c.user_id = pr.id;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
end;
$$;

create or replace function public.app_admin_set_role(
  p_actor_id text,
  p_profile_id text,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.profiles%rowtype;
  v_old_role text;
  v_now text := now()::text;
  v_make_primary boolean := false;
begin
  if not public.app_admin_actor_is_admin(p_actor_id) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_role not in ('admin', 'student') then
    raise exception 'Role must be admin or student';
  end if;

  if p_profile_id = p_actor_id then
    raise exception 'You cannot change your own role';
  end if;

  select * into v_target
  from public.profiles
  where id = p_profile_id
  for update;

  if not found or v_target.is_deleted then
    raise exception 'Profile not found';
  end if;

  if v_target.role = p_role then
    return jsonb_build_object(
      'id', v_target.id,
      'username', v_target.username,
      'email', v_target.email,
      'role', v_target.role,
      'isPrimaryAdmin', v_target.is_primary_admin,
      'isPasswordless', v_target.is_passwordless,
      'targetPaper', v_target.target_paper,
      'createdAt', v_target.created_at,
      'updatedAt', v_target.updated_at
    );
  end if;

  if v_target.role = 'admin' and v_target.is_primary_admin then
    raise exception 'The primary admin cannot be demoted';
  end if;

  if p_role = 'admin' then
    select not exists (
      select 1
      from public.profiles
      where role = 'admin'
        and is_primary_admin = true
        and is_deleted = false
    ) into v_make_primary;
  end if;

  v_old_role := v_target.role;

  update public.profiles
  set role = p_role,
      is_primary_admin = case when v_make_primary then true else is_primary_admin end,
      updated_at = v_now
  where id = p_profile_id
  returning * into v_target;

  insert into public.admin_audit_log
    (actor_profile_id, target_profile_id, action, old_role, new_role, metadata)
  values
    (p_actor_id, p_profile_id, 'set_role', v_old_role, p_role, '{}'::jsonb);

  return jsonb_build_object(
    'id', v_target.id,
    'username', v_target.username,
    'email', v_target.email,
    'role', v_target.role,
    'isPrimaryAdmin', v_target.is_primary_admin,
    'isPasswordless', v_target.is_passwordless,
    'targetPaper', v_target.target_paper,
    'createdAt', v_target.created_at,
    'updatedAt', v_target.updated_at
  );
end;
$$;

-- The primary admin must also not be soft-deleted through the profile delete flow.
create or replace function public.app_user_soft_delete(p_user_id text, p_updated_at text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  if exists (
    select 1 from public.profiles
    where id = p_user_id and is_primary_admin = true and is_deleted = false
  ) then
    raise exception 'The primary admin cannot be deleted';
  end if;

  update public.profiles
  set username = 'deleted-' || id,
      email = 'deleted-' || id || '@local.examforge',
      is_passwordless = false,
      is_deleted = true,
      updated_at = p_updated_at
  where id = p_user_id and is_deleted = false;
  get diagnostics v_count = row_count;

  update public.profile_credentials
  set password_hash = '!deleted', pin_hash = null, updated_at = p_updated_at
  where user_id = p_user_id;

  if v_count = 0 then raise exception 'profile missing'; end if;
  return v_count;
end;
$$;

grant execute on function public.app_admin_actor_is_admin(text) to authenticated;
grant execute on function public.app_admin_list_profiles(text, text, text, integer, integer) to authenticated;
grant execute on function public.app_admin_set_role(text, text, text) to authenticated;

-- Temporary bridge while the app still uses the profile-session model. The
-- Supabase Auth migration will revoke anon execute and remove p_actor_id.
grant execute on function public.app_admin_actor_is_admin(text) to anon;
grant execute on function public.app_admin_list_profiles(text, text, text, integer, integer) to anon;
grant execute on function public.app_admin_set_role(text, text, text) to anon;
