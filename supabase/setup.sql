-- Tables and access rules for a NEW, empty Supabase project.
-- Do not run this on the live TDA project, which already has them.
-- Full steps: docs/OWN-DATABASE.md. Run the files in supabase/migrations after this one.

-- ---------- each account's own data ----------
create table public.kv_store (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,
  value jsonb,
  updated_at timestamptz default now(),
  primary key (user_id, key)
);
alter table public.kv_store enable row level security;
revoke all on public.kv_store from public, anon, authenticated;
grant select, insert, update, delete on public.kv_store to authenticated;
grant all on public.kv_store to service_role;

create policy "own rows: read" on public.kv_store for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own rows: add" on public.kv_store for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own rows: change" on public.kv_store for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows: delete" on public.kv_store for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------- admins and notifications ----------
-- No policies on purpose: browsers can't touch these. Only the admin-actions
-- server function and my_notifications() (see migrations) use them.
create table public.admin_users (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from public, anon, authenticated;
grant all on public.admin_users to service_role;

create table public.notifications (
  id text primary key,
  subject text not null,
  body text not null,
  targets text[],
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;
grant all on public.notifications to service_role;

-- Ends every session of one account. Only the server function may call it.
create function public.admin_revoke_sessions(uid uuid)
returns void
language sql
security definer
set search_path = ''
as $$ delete from auth.sessions where user_id = uid $$;
revoke all on function public.admin_revoke_sessions(uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_sessions(uuid) to service_role;
