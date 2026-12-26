-- Stops signed-in users reading each other's notifications and email addresses.
--
-- Before: the policy notifications_select_all let every signed-in account read
-- every row, including `targets`, the list of recipient emails. The app only
-- hid other people's messages on screen.
-- After: the app calls my_notifications(), which returns only what the caller
-- may see and never shows one recipient another recipient's address.
--
-- Order matters. Run step 1, publish the matching index.html, then run step 2.
-- Admins read the full list only if their email is in public.admin_users, so
-- any admin listed only in the admin-actions function must be added there.

-- ---------- step 1: add the function (changes nothing for current users) ----------
create or replace function public.my_notifications()
returns table (id text, subject text, body text, targets text[], created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select lower(coalesce(auth.jwt() ->> 'email', '')) as email
  ), caller as (
    select me.email,
           exists (select 1 from public.admin_users a where lower(a.email) = me.email) as is_admin
    from me
  ), visible as (
    select n.id, n.subject, n.body, n.targets, n.created_at, c.is_admin, c.email,
           -- No targets means everyone, as in the app. Tagged posts are the
           -- public updates board and ignore targets.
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

-- ---------- step 2: close direct access (after index.html is published) ----------
-- drop policy if exists "notifications_select_all" on public.notifications;
