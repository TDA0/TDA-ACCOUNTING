-- Two-step sign-in: a password alone no longer opens an account that asks for a
-- code from a phone as well. Changes no saved data. Safe to run twice.
--
-- Order: publish the site, run this, then deploy admin-actions.
begin;

-- ---------- 1. saved data waits for the code ----------
-- "aal2" is how Supabase marks a session that has passed the second step.
-- An error, not an empty answer: an account that looks empty would invite the
-- app to start it afresh.
create or replace function private.second_step_passed()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and exists (
    select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'
  ) then
    raise exception 'Enter the code from your phone first' using errcode = '42501';
  end if;
  return true;
end $$;
revoke all on function private.second_step_passed() from public, anon;
grant execute on function private.second_step_passed() to authenticated;

-- Restrictive: it counts on top of the rules that keep each account to its owner.
drop policy if exists kv_store_second_step on public.kv_store;
create policy kv_store_second_step on public.kv_store as restrictive for all to authenticated
  using ((select private.second_step_passed()))
  with check ((select private.second_step_passed()));

-- ---------- 2. admins always need it ----------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (select 1 from public.admin_users a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create or replace function public.my_notifications()
returns table (id text, subject text, body text, targets text[], created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select lower(coalesce(auth.jwt() ->> 'email', '')) as email, private.is_admin() as is_admin
    where private.second_step_passed()
  ), visible as (
    select n.id, n.subject, n.body, n.targets, n.created_at, c.is_admin, c.email,
           (coalesce(cardinality(n.targets), 0) = 0
             or 'all' = any (n.targets)
             or n.subject ~* '^\[(update|error|fixed)\]') as for_everyone,
           (c.email <> '' and exists (
             select 1 from unnest(n.targets) as t(address) where lower(t.address) = c.email)) as for_me
    from public.notifications n cross join caller c
  )
  select v.id, v.subject, v.body,
         case when v.is_admin then v.targets
              when v.for_everyone then array['all']
              else array[auth.jwt() ->> 'email'] end,
         v.created_at
  from visible v
  where v.is_admin or v.for_everyone or v.for_me
  order by v.created_at desc
  limit 100
$$;
revoke all on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;

-- ---------- 3. which accounts have it, for admin-actions ----------
create or replace function public.admin_second_step_users()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(distinct f.user_id), '[]'::jsonb) from auth.mfa_factors f where f.status::text = 'verified'
$$;
revoke all on function public.admin_second_step_users() from public, anon, authenticated;
grant execute on function public.admin_second_step_users() to service_role;

commit;
