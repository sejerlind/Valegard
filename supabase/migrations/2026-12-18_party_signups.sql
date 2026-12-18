-- Replaces one-player claiming with a party signing up together.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run, and safe whether or not 2026-12-18_claiming.sql was run.
-- If it was, existing claims are carried across before its columns go.
--
-- A posting is taken by a group, not a person: several players join it,
-- the tag shows how many against the recommended party size, and the
-- status turns to claimed while anyone is on it.

create table if not exists public.job_signups (
  job_id     uuid not null references public.jobs (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (job_id, user_id)
);

create index if not exists job_signups_user_idx on public.job_signups (user_id);

alter table public.job_signups enable row level security;

/*
 * Any signed-in reader may see who is on a posting: that is the point of
 * signing up together. Rows hold user ids, not addresses; names come from
 * job_party() below.
 *
 * Writing is through the functions only, so nobody can sign somebody else
 * up or remove them.
 */
drop policy if exists "Signups are visible to members" on public.job_signups;
create policy "Signups are visible to members"
  on public.job_signups
  for select
  to authenticated
  using (true);

-- Carry across anything the single-claim version recorded.
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'jobs'
       and column_name = 'claimed_by'
  ) then
    insert into public.job_signups (job_id, user_id)
    select id, claimed_by from public.jobs where claimed_by is not null
    on conflict do nothing;
  end if;
end;
$$;

drop function if exists public.claim_job(text);
drop function if exists public.release_job(text);
drop function if exists public.claimant_email(text);
drop function if exists public.admin_claimants();

alter table public.jobs drop column if exists claimed_by;
alter table public.jobs drop column if exists claimed_at;

-- ---------------------------------------------------------------------------
-- Joining and leaving
-- ---------------------------------------------------------------------------

/* Keeps status in step: claimed while anyone is on it, open when empty. */
create or replace function public.sync_job_status(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_status text;
begin
  select count(*) into v_count
    from public.job_signups where job_id = p_job_id;

  select status into v_status from public.jobs where id = p_job_id;

  -- Never override a posting the DM has finished or expired.
  if v_status in ('completed', 'expired') then
    return;
  end if;

  update public.jobs
     set status = case when v_count > 0 then 'claimed' else 'open' end
   where id = p_job_id;
end;
$$;

create or replace function public.join_job(p_code text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.jobs%rowtype;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  select * into v_job from public.jobs
   where code ilike p_code and is_visible
   limit 1;

  if not found then
    raise exception 'no posting with code %', p_code;
  end if;

  if v_job.status in ('completed', 'expired') then
    raise exception 'that posting is no longer taking anyone';
  end if;

  -- The upper end of the recommended party size is a real limit.
  select count(*) into v_count
    from public.job_signups where job_id = v_job.id;

  if v_job.party_max is not null
     and v_count >= v_job.party_max
     and not exists (
       select 1 from public.job_signups
        where job_id = v_job.id and user_id = auth.uid()
     )
  then
    raise exception 'that party is already full (% of %)', v_count, v_job.party_max;
  end if;

  insert into public.job_signups (job_id, user_id)
  values (v_job.id, auth.uid())
  on conflict do nothing;

  perform public.sync_job_status(v_job.id);

  select count(*) into v_count
    from public.job_signups where job_id = v_job.id;
  return v_count;
end;
$$;

create or replace function public.leave_job(p_code text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.jobs%rowtype;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  select * into v_job from public.jobs where code ilike p_code limit 1;

  if not found then
    raise exception 'no posting with code %', p_code;
  end if;

  delete from public.job_signups
   where job_id = v_job.id and user_id = auth.uid();

  perform public.sync_job_status(v_job.id);

  select count(*) into v_count
    from public.job_signups where job_id = v_job.id;
  return v_count;
end;
$$;

/*
 * The names on a posting, for the players on it to see each other. The
 * part of the address before the @, so the board does not print full
 * email addresses at anyone.
 */
create or replace function public.job_party(p_code text)
returns text[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_names text[];
begin
  if auth.uid() is null then
    return '{}';
  end if;

  select coalesce(array_agg(split_part(u.email, '@', 1) order by s.created_at), '{}')
    into v_names
    from public.job_signups s
    join public.jobs j on j.id = s.job_id
    join auth.users u on u.id = s.user_id
   where j.code ilike p_code;

  return v_names;
end;
$$;

/* Every party at once, for the DM's list. */
create or replace function public.admin_parties()
returns table (code text, member text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
  select j.code, u.email::text
    from public.job_signups s
    join public.jobs j on j.id = s.job_id
    join auth.users u on u.id = s.user_id
   order by j.code, s.created_at;
end;
$$;

revoke all on function
  public.sync_job_status(uuid),
  public.join_job(text),
  public.leave_job(text),
  public.job_party(text),
  public.admin_parties()
from public;

grant execute on function
  public.join_job(text),
  public.leave_job(text),
  public.job_party(text),
  public.admin_parties()
to authenticated;
