-- An admin can pause someone's two-step sign-in for up to an hour, to open their account
-- and fix something. Changes no saved data. Safe to run twice.
--
-- Order: publish the site, run this, then deploy admin-actions.

-- The pause is read from the account itself, not from the session: a session keeps its
-- old values for up to an hour, and turning the code back on has to count at once.
-- Only admin-actions can write it. The two-hour limit is a second lock on a wrong value.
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
  ) and not exists (
    select 1 from auth.users u where u.id = auth.uid()
      and (u.raw_app_meta_data ->> 'second_step_paused_until')::timestamptz between now() and now() + interval '2 hours'
  ) then
    raise exception 'Enter the code from your phone first' using errcode = '42501';
  end if;
  return true;
end $$;
revoke all on function private.second_step_passed() from public, anon;
grant execute on function private.second_step_passed() to authenticated;
