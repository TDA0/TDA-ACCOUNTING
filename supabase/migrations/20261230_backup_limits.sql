-- Closes what the break-in test of 2026-12-30 got through. Nobody could read or change the
-- nightly copies, but one account could stop them for everyone, or fill the disk with them.
-- Changes no saved data. Safe to run twice.
begin;

-- ---------- 1. what one account may save ----------
-- Before: 100 MB, and any number. 9e131000 takes a few bytes to save and 131,000 to show,
-- so a small save could grow past what the server can hold when something read it.
-- After: 20 MB (years of entries are far below 1 MB) and only numbers of a normal length.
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
  -- No auth.uid() means our own server function, which may save for a user.
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'Not your account' using errcode = '42501';
  end if;
  if length(new.key) > 100 then raise exception 'Key too long'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kv_store ' || new.user_id::text, 0));
  select count(*), coalesce(sum(pg_column_size(k.value)), 0) into others, others_size
    from public.kv_store k where k.user_id = new.user_id and k.key <> new.key;
  if others >= 100 then raise exception 'Too many saved items'; end if;
  if others_size + pg_column_size(new.value) > 20 * 1024 * 1024 then raise exception 'Storage limit reached'; end if;
  -- JavaScript's own small rounding errors (5.6e-17) are normal and stay allowed.
  if jsonb_path_exists(new.value, 'strict $.** ? (@ > 1e60 || @ < -1e60 || (@ > 0 && @ < 1e-60) || (@ < 0 && @ > -1e-60))')
    or exists (select 1 from jsonb_path_query(new.value, 'strict $.** ? (@ == 0)') zero where scale(zero::numeric) > 60)
  then raise exception 'Number out of range'; end if;
  return new;
end $$;
revoke all on function private.limit_kv_store() from public, anon, authenticated;

-- ---------- 2. the nightly copy ----------
-- Before: one account that could not be copied stopped the copies of all, and a large one
-- that changed every night filled the disk and shortened how long everyone's copies stay.
-- After: accounts are copied one by one, without turning them into text. One that needs too
-- much room gets no new copy, and never pushes out older ones, its own included.
create or replace function private.back_up(today date default current_date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  mb constant bigint := 1024 * 1024;
  account uuid;
  adding bigint;
  own bigint;
  total bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kv_backups', 0));
  delete from private.kv_backups where last_day < today - 30;
  for account in select distinct k.user_id from public.kv_store k loop
    begin
      -- What did not change since its last copy takes no more room.
      update private.kv_backups b set last_day = today
        from public.kv_store k
        where b.user_id = account and k.user_id = account and k.key = b.key and k.value is not distinct from b.value
          and b.id = (select max(l.id) from private.kv_backups l where l.user_id = account and l.key = b.key);
      select coalesce(sum(pg_column_size(k.value)), 0) into adding from public.kv_store k
        where k.user_id = account and not exists (
          select 1 from private.kv_backups b where b.user_id = account and b.key = k.key and b.last_day = today
            and b.id = (select max(l.id) from private.kv_backups l where l.user_id = account and l.key = k.key));
      select coalesce(sum(pg_column_size(b.value)) filter (where b.user_id = account), 0), coalesce(sum(pg_column_size(b.value)), 0)
        into own, total from private.kv_backups b;
      if own + adding > 40 * mb or total + adding > (case when adding > mb then 150 else 300 end) * mb then
        raise warning 'No new copy of account %: % bytes is too much', account, adding;
        continue;
      end if;
      insert into private.kv_backups (user_id, key, value, updated_at, first_day, last_day)
        select k.user_id, k.key, k.value, k.updated_at, today, today
        from public.kv_store k
        left join lateral (
          select b.id, b.value from private.kv_backups b
          where b.user_id = account and b.key = k.key order by b.id desc limit 1) latest on true
        where k.user_id = account and (latest.id is null or k.value is distinct from latest.value);
    exception when others then
      raise warning 'No new copy of account %: %', account, sqlerrm;
    end;
  end loop;
end $$;
revoke all on function private.back_up(date) from public, anon, authenticated, service_role;
alter table private.kv_backups drop column if exists digest;

-- ---------- 3. profile photos for the Admin page ----------
-- Before: a "photo" that was a list instead of text could stop the photos of a whole page.
create or replace function public.admin_user_photos(ids uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.user_id, p.photo), '{}'::jsonb)
  from (
    -- The stored size is known without opening the value.
    select k.user_id, case when pg_column_size(k.value) <= 1000000 and jsonb_typeof(k.value -> 'avatar') = 'string'
      then k.value ->> 'avatar' end as photo
    from public.kv_store k
    where k.key = 'profile' and k.user_id = any (ids[1:50])
  ) p
  where p.photo like 'data:image/%' and length(p.photo) <= 300000
$$;
revoke all on function public.admin_user_photos(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_user_photos(uuid[]) to service_role;

commit;
