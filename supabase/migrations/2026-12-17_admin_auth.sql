-- Lets an approved account sign in and edit the job board from the site.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- ORDER OF OPERATIONS
--   1. Create your user first: Authentication -> Users -> Add user,
--      with "Auto Confirm User" ticked so no email is needed.
--   2. Run this whole file.
--   3. Edit the grant at the bottom to your email and run that.
--
-- Writes are refused unless the account has a row in public.admins, so
-- simply holding an account is not enough to change anything.

-- ---------------------------------------------------------------------------
-- Who is an admin
-- ---------------------------------------------------------------------------

create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Deliberately no policies: the table is unreachable from the browser. The
-- function below is the only thing that reads it, and it runs as the owner.

/*
 * security definer lets the policies below consult public.admins without
 * granting anyone read access to it, and avoids a policy that would other-
 * wise have to query a table that is itself protected by a policy.
 * search_path is pinned so the body cannot be redirected by the caller.
 */
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admins where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- What an admin may do to the job board
-- ---------------------------------------------------------------------------

-- The public still sees visible postings only; this policy sits alongside
-- that one and widens what an admin gets back, hidden postings included.
drop policy if exists "Admins read every posting" on public.jobs;
create policy "Admins read every posting"
  on public.jobs
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins create postings" on public.jobs;
create policy "Admins create postings"
  on public.jobs
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins change postings" on public.jobs;
create policy "Admins change postings"
  on public.jobs
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins remove postings" on public.jobs;
create policy "Admins remove postings"
  on public.jobs
  for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Grant yourself admin
--
-- Replace the address, then run these two statements. The select afterwards
-- should return one row; if it returns none, the user does not exist yet.
-- ---------------------------------------------------------------------------

-- insert into public.admins (user_id, note)
-- select id, 'Primary DM' from auth.users where email = 'you@example.com'
-- on conflict (user_id) do nothing;

-- select u.email, a.note, a.created_at
--   from public.admins a join auth.users u on u.id = a.user_id;
