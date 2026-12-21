-- Just enough Supabase to run the campaign's migrations in a plain
-- Postgres: the two roles, auth.users, auth.uid(), and the real is_admin()
-- over the real admins table. auth.uid() reads a session setting here,
-- which is what lets the tests speak as one account and then another.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end
$$;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;

create table if not exists auth.users (
  id    uuid primary key,
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('test.uid', true), '')::uuid;
$$;

grant execute on function auth.uid() to anon, authenticated;

-- Verbatim from 2026-12-17_admin_auth.sql.
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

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

-- From 2026-12-19_skill_tree.sql: recipes.profession points at this.
create table if not exists public.skill_branches (
  key        text primary key,
  title      text not null,
  kind       text not null default 'profession',
  blurb      text,
  sort_order integer not null default 0
);

alter table public.skill_branches enable row level security;
