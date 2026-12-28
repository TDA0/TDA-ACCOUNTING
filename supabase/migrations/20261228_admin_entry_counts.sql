-- Counts every account's entries inside the database, for the Admin page.
--
-- Before: admin-actions read every user's whole ledger, receipts included, only
-- to count it. A few very large accounts could make the user list fail.
-- After: it asks for the numbers only.
--
-- Order: run this, then deploy admin-actions. Changes no saved data. Safe to run twice.
create or replace function public.admin_entry_counts()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k.user_id, jsonb_array_length(k.value)), '{}'::jsonb)
  from public.kv_store k
  where k.key = 'entries' and jsonb_typeof(k.value) = 'array'
$$;

revoke all on function public.admin_entry_counts() from public, anon, authenticated;
grant execute on function public.admin_entry_counts() to service_role;
