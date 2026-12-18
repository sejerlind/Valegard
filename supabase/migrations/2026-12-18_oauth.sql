-- OAuth for the remote MCP endpoint, so a connector is added by pasting a
-- URL and signing in, with no password typed into a config field.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- WHY THESE TABLES ARE UNREACHABLE
--
-- All three have row level security on and deliberately no policies, so
-- nothing can touch them with the publishable key. The security definer
-- functions below are the only way in, and each one does a single narrow
-- job. That keeps the site's database access least-privilege: no service
-- role key is needed anywhere, which is one fewer powerful secret to hold.
--
-- WHAT IS STORED
--
-- A grant keeps the user's Supabase refresh token so the endpoint can mint
-- a short-lived access token later and write *as that person*. Row level
-- security therefore stays the only thing deciding what may change, exactly
-- as it does for the website.
--
-- Our own tokens are stored only as SHA-256 hashes: a leak of the table
-- would not let anyone call the API.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.oauth_clients (
  client_id     uuid primary key default gen_random_uuid(),
  client_name   text,
  redirect_uris text[] not null,
  created_at    timestamptz not null default now()
);

create table if not exists public.oauth_codes (
  code             text primary key,
  client_id        uuid not null references public.oauth_clients (client_id) on delete cascade,
  redirect_uri     text not null,
  code_challenge   text not null,
  user_id          uuid not null references auth.users (id) on delete cascade,
  supabase_refresh text not null,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now()
);

create table if not exists public.oauth_tokens (
  access_hash      text primary key,
  refresh_hash     text unique not null,
  client_id        uuid not null references public.oauth_clients (client_id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  supabase_refresh text not null,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now()
);

alter table public.oauth_clients enable row level security;
alter table public.oauth_codes   enable row level security;
alter table public.oauth_tokens  enable row level security;

-- No policies on purpose. See the note at the top.

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

/* Dynamic client registration: any MCP client may register itself. */
create or replace function public.oauth_register_client(
  p_name text,
  p_redirect_uris text[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client_id uuid;
begin
  if p_redirect_uris is null or array_length(p_redirect_uris, 1) is null then
    raise exception 'at least one redirect_uri is required';
  end if;

  insert into public.oauth_clients (client_name, redirect_uris)
  values (p_name, p_redirect_uris)
  returning client_id into v_client_id;

  return v_client_id;
end;
$$;

/* The redirect_uris a client registered, so authorize can check one. */
create or replace function public.oauth_client_redirects(p_client_id uuid)
returns text[]
language sql
security definer
set search_path = public, pg_temp
as $$
  select redirect_uris from public.oauth_clients where client_id = p_client_id;
$$;

/*
 * Records an authorization code for the CALLER's own account: user_id comes
 * from auth.uid(), never from an argument, so a code cannot be minted for
 * somebody else even by calling this directly.
 */
create or replace function public.oauth_create_code(
  p_code text,
  p_client_id uuid,
  p_redirect_uri text,
  p_code_challenge text,
  p_supabase_refresh text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  delete from public.oauth_codes where expires_at < now();

  insert into public.oauth_codes (
    code, client_id, redirect_uri, code_challenge,
    user_id, supabase_refresh, expires_at
  )
  values (
    p_code, p_client_id, p_redirect_uri, p_code_challenge,
    auth.uid(), p_supabase_refresh, now() + interval '5 minutes'
  );
end;
$$;

/* Single use: the row is returned and deleted in one step. */
create or replace function public.oauth_take_code(p_code text)
returns table (
  client_id uuid,
  redirect_uri text,
  code_challenge text,
  user_id uuid,
  supabase_refresh text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  delete from public.oauth_codes c
   where c.code = p_code and c.expires_at > now()
  returning c.client_id, c.redirect_uri, c.code_challenge, c.user_id, c.supabase_refresh;
end;
$$;

create or replace function public.oauth_save_token(
  p_access_hash text,
  p_refresh_hash text,
  p_client_id uuid,
  p_user_id uuid,
  p_supabase_refresh text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.oauth_tokens where expires_at < now() - interval '90 days';

  insert into public.oauth_tokens (
    access_hash, refresh_hash, client_id, user_id, supabase_refresh, expires_at
  )
  values (
    p_access_hash, p_refresh_hash, p_client_id, p_user_id,
    p_supabase_refresh, p_expires_at
  );
end;
$$;

create or replace function public.oauth_lookup_token(p_access_hash text)
returns table (user_id uuid, supabase_refresh text, expired boolean)
language sql
security definer
set search_path = public, pg_temp
as $$
  select t.user_id, t.supabase_refresh, t.expires_at <= now()
    from public.oauth_tokens t
   where t.access_hash = p_access_hash;
$$;

/* Supabase rotates refresh tokens on use, so the new one must be kept. */
create or replace function public.oauth_update_refresh(
  p_access_hash text,
  p_supabase_refresh text
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.oauth_tokens
     set supabase_refresh = p_supabase_refresh
   where access_hash = p_access_hash;
$$;

/* Our own refresh grant: consumes the old row and returns what it held. */
create or replace function public.oauth_take_refresh(p_refresh_hash text)
returns table (client_id uuid, user_id uuid, supabase_refresh text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  delete from public.oauth_tokens t
   where t.refresh_hash = p_refresh_hash
  returning t.client_id, t.user_id, t.supabase_refresh;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function
  public.oauth_register_client(text, text[]),
  public.oauth_client_redirects(uuid),
  public.oauth_create_code(text, uuid, text, text, text),
  public.oauth_take_code(text),
  public.oauth_save_token(text, text, uuid, uuid, text, timestamptz),
  public.oauth_lookup_token(text),
  public.oauth_update_refresh(text, text),
  public.oauth_take_refresh(text)
from public;

grant execute on function
  public.oauth_register_client(text, text[]),
  public.oauth_client_redirects(uuid),
  public.oauth_take_code(text),
  public.oauth_save_token(text, text, uuid, uuid, text, timestamptz),
  public.oauth_lookup_token(text),
  public.oauth_update_refresh(text, text),
  public.oauth_take_refresh(text)
to anon, authenticated;

-- Creating a code requires a signed-in caller; the function also checks.
grant execute on function public.oauth_create_code(text, uuid, text, text, text)
to authenticated;
