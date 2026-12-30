-- A copy of everyone's saved data, every night, inside the database. The free plan of
-- Supabase makes no backups. This one helps after a mistake, a fault in the app or a wiped
-- account. It is lost together with the project, so a full backup from Settings kept
-- somewhere else is still worth having.
begin;

create schema if not exists private;

-- One row for each version of each saved item, with the first and last night it was found.
create table private.kv_backups (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  key text not null,
  value jsonb,
  updated_at timestamptz,
  digest text not null,
  first_day date not null,
  last_day date not null
);
create index kv_backups_item on private.kv_backups (user_id, key, id desc);
-- Closed to browsers and to the admin function: only the owner of the database gets in.
alter table private.kv_backups enable row level security;
revoke all on private.kv_backups from public, anon, authenticated, service_role;

-- Tonight's copy. What did not change since the last one takes no more room.
-- Versions that were replaced or deleted go after 30 days, or 7 when they need over 200 MB.
create function private.back_up(today date default current_date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  keep_days int := case when pg_catalog.pg_total_relation_size('private.kv_backups') > 200 * 1024 * 1024 then 7 else 30 end;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kv_backups', 0));
  with latest as (
    select distinct on (b.user_id, b.key) b.id, b.user_id, b.key, b.digest
    from private.kv_backups b order by b.user_id, b.key, b.id desc
  )
  update private.kv_backups b set last_day = today
    from latest l join public.kv_store k on k.user_id = l.user_id and k.key = l.key
    where b.id = l.id and l.digest = pg_catalog.md5(coalesce(k.value::text, ''));
  insert into private.kv_backups (user_id, key, value, updated_at, digest, first_day, last_day)
    select k.user_id, k.key, k.value, k.updated_at, pg_catalog.md5(coalesce(k.value::text, '')), today, today
    from public.kv_store k
    where pg_catalog.md5(coalesce(k.value::text, '')) is distinct from (
      select b.digest from private.kv_backups b
      where b.user_id = k.user_id and b.key = k.key order by b.id desc limit 1);
  delete from private.kv_backups where last_day < today - keep_days;
end $$;
revoke all on function private.back_up(date) from public, anon, authenticated, service_role;

-- Puts one account back to how it was on a night, and says how many items that was. What is
-- there now is copied first, so this can be undone the same way. Run it by hand:
--   select private.restore_backup('the user id', '2026-12-31');
create function private.restore_backup(uid uuid, day date)
returns int
language plpgsql
set search_path = ''
as $$
declare
  restored int;
begin
  perform private.back_up();
  insert into public.kv_store (user_id, key, value, updated_at)
    select distinct on (b.key) b.user_id, b.key, b.value, pg_catalog.clock_timestamp()
    from private.kv_backups b
    where b.user_id = uid and day between b.first_day and b.last_day
    order by b.key, b.id desc
  on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at;
  get diagnostics restored = row_count;
  return restored;
end $$;
revoke all on function private.restore_backup(uuid, date) from public, anon, authenticated, service_role;

-- The first copy now, then every night at 00:30 UTC.
select private.back_up();

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('daily backup', '30 0 * * *', 'select private.back_up()');

commit;
