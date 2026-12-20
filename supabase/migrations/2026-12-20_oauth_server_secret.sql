-- Closes the OAuth helper functions to the public.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- WHAT WAS WRONG
--
-- 2026-12-18_oauth.sql grants execute on the helper functions to `anon`,
-- and they are security definer, so row level security does not apply to
-- them. The publishable key is public by design, which left two of them
-- open to anyone on the internet:
--
--   oauth_register_client  unbounded insert into oauth_clients
--   oauth_save_token       unbounded insert into oauth_tokens, naming any
--                          user_id it likes
--
-- and made oauth_lookup_token an unauthenticated oracle turning an access
-- hash into that person's Supabase refresh token in the clear.
--
-- WHY THE GRANT STAYS
--
-- The site talks to PostgREST with the publishable key, so its requests
-- arrive as `anon`. Revoking `anon` would lock out the token endpoint as
-- well as the attacker. The alternative is a service role key, which would
-- hand over every table at once if it leaked. So the grant stays and each
-- function now demands a shared secret that only the server holds: a leak
-- of it reaches these seven functions and nothing else.
--
-- oauth_create_code is deliberately left alone. It is granted to
-- `authenticated`, not `anon`, and takes the account from auth.uid() rather
-- than an argument, so the caller's own token is already the gate.
--
-- ORDER OF OPERATIONS — follow it, or every connector has to be added again
--
--   1. Run this file. The gate is dormant until step 3, so the site keeps
--      working while you deploy.
--   2. Set VALEGARD_OAUTH_SECRET on Vercel and in .env.local, then deploy.
--      Generate one with:
--        node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
--   3. Arm the gate with the statement at the bottom of this file, pasting
--      the same value.
--   4. Run the check at the very bottom. It must say armed.

-- ---------------------------------------------------------------------------
-- Where the secret lives
--
-- Only the hash is stored, so reading this table tells you nothing you could
-- replay. Row level security is on with no policies, the way oauth_clients
-- and the rest are, so the browser cannot reach it at all.
-- ---------------------------------------------------------------------------

create table if not exists public.server_secrets (
  name        text primary key,
  secret_hash text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.server_secrets enable row level security;

comment on table public.server_secrets is
  'SHA-256 of each server-only shared secret. No policies: unreachable from the browser.';

/*
 * sha256() and encode() are core Postgres, not pgcrypto, so this does not
 * depend on which schema the extension landed in. search_path is pinned so
 * the body cannot be redirected by the caller.
 *
 * Not granted to anyone: the functions below are security definer and run
 * as the owner, which is the only caller this needs.
 */
create or replace function public.is_service(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_secret is not null
     and exists (
       select 1 from public.server_secrets
        where name = 'oauth'
          and secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
     );
$$;

revoke all on function public.is_service(text) from public;

/*
 * The gate. Dormant until a row is inserted for 'oauth', so step 1 of the
 * rollout above cannot take the site down on its own — and once that row
 * exists there is no way back to open access except deleting it.
 */
create or replace function public.require_service(p_secret text)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.server_secrets where name = 'oauth') then
    return; -- not armed yet
  end if;

  if not public.is_service(p_secret) then
    raise exception 'this function is for the server only'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;

revoke all on function public.require_service(text) from public;

-- ---------------------------------------------------------------------------
-- The functions, each behind the gate
--
-- p_secret defaults to null so that a call made by the currently deployed
-- code still resolves while you are between steps 1 and 2. Once the gate is
-- armed a null secret is refused like any other wrong one.
--
-- The old signatures are dropped rather than replaced: adding a parameter
-- would otherwise leave the open version sitting beside the closed one.
-- ---------------------------------------------------------------------------

drop function if exists public.oauth_register_client(text, text[]);

create or replace function public.oauth_register_client(
  p_name text,
  p_redirect_uris text[],
  p_secret text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client_id uuid;
begin
  perform public.require_service(p_secret);

  if p_redirect_uris is null or array_length(p_redirect_uris, 1) is null then
    raise exception 'at least one redirect_uri is required';
  end if;

  insert into public.oauth_clients (client_name, redirect_uris)
  values (p_name, p_redirect_uris)
  returning client_id into v_client_id;

  return v_client_id;
end;
$$;

drop function if exists public.oauth_client_redirects(uuid);

create or replace function public.oauth_client_redirects(
  p_client_id uuid,
  p_secret text default null
)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uris text[];
begin
  perform public.require_service(p_secret);

  select redirect_uris into v_uris
    from public.oauth_clients where client_id = p_client_id;

  return v_uris;
end;
$$;

drop function if exists public.oauth_take_code(text);

create or replace function public.oauth_take_code(
  p_code text,
  p_secret text default null
)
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
  perform public.require_service(p_secret);

  return query
  delete from public.oauth_codes c
   where c.code = p_code and c.expires_at > now()
  returning c.client_id, c.redirect_uri, c.code_challenge, c.user_id, c.supabase_refresh;
end;
$$;

drop function if exists public.oauth_save_token(text, text, uuid, uuid, text, timestamptz);

create or replace function public.oauth_save_token(
  p_access_hash text,
  p_refresh_hash text,
  p_client_id uuid,
  p_user_id uuid,
  p_supabase_refresh text,
  p_expires_at timestamptz,
  p_secret text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_service(p_secret);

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

drop function if exists public.oauth_lookup_token(text);

create or replace function public.oauth_lookup_token(
  p_access_hash text,
  p_secret text default null
)
returns table (user_id uuid, supabase_refresh text, expired boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_service(p_secret);

  return query
  select t.user_id, t.supabase_refresh, t.expires_at <= now()
    from public.oauth_tokens t
   where t.access_hash = p_access_hash;
end;
$$;

drop function if exists public.oauth_update_refresh(text, text);

create or replace function public.oauth_update_refresh(
  p_access_hash text,
  p_supabase_refresh text,
  p_secret text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_service(p_secret);

  update public.oauth_tokens
     set supabase_refresh = p_supabase_refresh
   where access_hash = p_access_hash;
end;
$$;

drop function if exists public.oauth_take_refresh(text);

create or replace function public.oauth_take_refresh(
  p_refresh_hash text,
  p_secret text default null
)
returns table (client_id uuid, user_id uuid, supabase_refresh text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.require_service(p_secret);

  return query
  delete from public.oauth_tokens t
   where t.refresh_hash = p_refresh_hash
  returning t.client_id, t.user_id, t.supabase_refresh;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
--
-- A freshly created function grants execute to PUBLIC, so revoke first. The
-- grant to anon is what lets the site reach these with the publishable key;
-- require_service above is what stops everybody else.
-- ---------------------------------------------------------------------------

revoke all on function
  public.oauth_register_client(text, text[], text),
  public.oauth_client_redirects(uuid, text),
  public.oauth_take_code(text, text),
  public.oauth_save_token(text, text, uuid, uuid, text, timestamptz, text),
  public.oauth_lookup_token(text, text),
  public.oauth_update_refresh(text, text, text),
  public.oauth_take_refresh(text, text)
from public;

grant execute on function
  public.oauth_register_client(text, text[], text),
  public.oauth_client_redirects(uuid, text),
  public.oauth_take_code(text, text),
  public.oauth_save_token(text, text, uuid, uuid, text, timestamptz, text),
  public.oauth_lookup_token(text, text),
  public.oauth_update_refresh(text, text, text),
  public.oauth_take_refresh(text, text)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- STEP 3 — arm the gate
--
-- Paste the same value you put in VALEGARD_OAUTH_SECRET and run this. Only
-- its hash is stored. Until you run it the functions stay open, exactly as
-- they are today.
-- ---------------------------------------------------------------------------

-- insert into public.server_secrets (name, secret_hash)
-- values ('oauth', encode(sha256(convert_to('PASTE_THE_SECRET_HERE', 'UTF8')), 'hex'))
-- on conflict (name) do update
--    set secret_hash = excluded.secret_hash, updated_at = now();

-- ---------------------------------------------------------------------------
-- STEP 4 — check it
--
-- Armed?
--
--   select case when exists (select 1 from public.server_secrets where name = 'oauth')
--               then 'armed' else 'OPEN — anyone can still call these' end;
--
-- And from a terminal, with the publishable key, this must now fail with
-- "this function is for the server only" rather than returning a client id:
--
--   curl -X POST "https://bacxcmliegiyjkrtuqxo.supabase.co/rest/v1/rpc/oauth_register_client" \
--     -H "apikey: <publishable key>" \
--     -H "Content-Type: application/json" \
--     -d '{"p_name":"probe","p_redirect_uris":["https://example.com/cb"]}'
--
-- Clearing out anything that got registered before the gate went up:
--
--   delete from public.oauth_clients c
--    where not exists (select 1 from public.oauth_tokens t where t.client_id = c.client_id)
--      and not exists (select 1 from public.oauth_codes k where k.client_id = c.client_id);
-- ---------------------------------------------------------------------------
