-- Tightens the database after the security review of 2026-12-27.
-- Changes no saved data. Safe to run twice.
--
-- Order: run this, publish the site, then turn off "Allow public access" in
-- Realtime settings.
begin;

-- ---------- 1. spare permissions ----------
-- Row-level rules already blocked these tables, but browsers had no reason to
-- hold any permission on them. They are read through my_notifications() and
-- the admin-actions function only.
revoke all on public.admin_users from anon, authenticated;
revoke all on public.notifications from anon, authenticated;
revoke all on public.kv_store from anon, authenticated;
grant select, insert, update, delete on public.kv_store to authenticated;

-- The same four rules existed twice; the kv_store_*_own set stays.
do $$ begin
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'kv_store'
      and policyname in ('kv_store_select_own', 'kv_store_insert_own', 'kv_store_update_own', 'kv_store_delete_own')) = 4 then
    drop policy if exists "Users can read own data" on public.kv_store;
    drop policy if exists "Users can insert own data" on public.kv_store;
    drop policy if exists "Users can update own data" on public.kv_store;
    drop policy if exists "Users can delete own data" on public.kv_store;
  end if;
end $$;

-- A table or function added later is closed until someone opens it on purpose.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- ---------- 2. one account can't fill the database ----------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.limit_kv_store()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  others bigint;
  others_size bigint;
begin
  if length(new.key) > 100 then raise exception 'Key too long'; end if;
  select count(*), coalesce(sum(pg_column_size(k.value)), 0) into others, others_size
    from public.kv_store k where k.user_id = new.user_id and k.key <> new.key;
  if others >= 100 then raise exception 'Too many saved items'; end if;
  if others_size + pg_column_size(new.value) > 100 * 1024 * 1024 then raise exception 'Storage limit reached'; end if;
  return new;
end $$;
revoke all on function private.limit_kv_store() from public, anon, authenticated;

drop trigger if exists limit_kv_store on public.kv_store;
create trigger limit_kv_store before insert or update on public.kv_store
  for each row execute function private.limit_kv_store();

-- ---------- 3. who is online: signed-in users report, only admins see ----------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- Joining needs permission to read something; nothing is ever broadcast here.
drop policy if exists online_users_join on realtime.messages;
create policy online_users_join on realtime.messages for select to authenticated
  using ((select realtime.topic()) = 'online-users'
    and (extension = 'broadcast' or (extension = 'presence' and (select private.is_admin()))));
drop policy if exists online_users_report on realtime.messages;
create policy online_users_report on realtime.messages for insert to authenticated
  with check ((select realtime.topic()) = 'online-users' and extension = 'presence');

commit;
