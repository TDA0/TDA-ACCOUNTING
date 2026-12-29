-- Closes what the break-in test of 2026-12-29 got through. Changes no saved data.
-- Safe to run twice.
--
-- Order: run this, then deploy admin-actions.
begin;

-- ---------- 1. the storage limit of an account ----------
-- Before: saves sent at the same moment did not see each other, so together they
-- could pass the limit. And the limit was checked before the owner, so the error
-- told a stranger how much someone else's account holds.
-- After: only the owner's own save is counted, one at a time.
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
  if others_size + pg_column_size(new.value) > 100 * 1024 * 1024 then raise exception 'Storage limit reached'; end if;
  return new;
end $$;
revoke all on function private.limit_kv_store() from public, anon, authenticated;

-- ---------- 2. profile photos for the Admin page ----------
-- Before: admin-actions received every photo, whatever its size, and dropped the
-- large ones afterwards. A few accounts with a huge "photo" could use up its memory.
-- After: only real pictures of a normal size leave the database.
create or replace function public.admin_user_photos(ids uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.user_id, p.photo), '{}'::jsonb)
  from (
    -- The stored size is known without opening the value.
    select k.user_id, case when pg_column_size(k.value) <= 1000000 then k.value ->> 'avatar' end as photo
    from public.kv_store k
    where k.key = 'profile' and k.user_id = any (ids[1:50])
  ) p
  where p.photo like 'data:image/%' and length(p.photo) <= 300000
$$;
revoke all on function public.admin_user_photos(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_user_photos(uuid[]) to service_role;

commit;
