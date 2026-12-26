-- Lets a banned person who is still signed in read why, and until when.
--
-- Before: the admin-actions function answered "get_ban_info" for any email
-- address, without a login, so anyone could look up another person's ban.
-- After: my_ban_info() answers only about the caller's own account.
--
-- Order: run this, publish the site, then deploy admin-actions.
create or replace function public.my_ban_info()
returns table (reason text, until timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.raw_app_meta_data ->> 'ban_reason',
         case when (u.raw_app_meta_data ->> 'ban_forever')::boolean then null
              else (u.raw_app_meta_data ->> 'ban_until')::timestamptz end
  from auth.users u
  where u.id = auth.uid() and u.banned_until > now()
$$;

revoke all on function public.my_ban_info() from public, anon;
grant execute on function public.my_ban_info() to authenticated;
