-- Lets a player claim a posting for their party.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- WHY FUNCTIONS RATHER THAN AN UPDATE POLICY
--
-- Row level security works on rows, not columns. An update policy letting
-- players claim would let them rewrite the reward and the threat too.
-- These two functions are the only writing a non-admin can do, and each
-- touches exactly the three claim columns.

alter table public.jobs
  add column if not exists claimed_by uuid references auth.users (id) on delete set null,
  add column if not exists claimed_at timestamptz;

comment on column public.jobs.claimed_by is
  'The account that took this posting. Null when nobody has.';

create index if not exists jobs_claimed_by_idx on public.jobs (claimed_by);

/*
 * Claims an open posting for the caller. Fails loudly rather than
 * silently overwriting somebody else's claim.
 */
create or replace function public.claim_job(p_code text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.jobs%rowtype;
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

  if v_job.status = 'completed' or v_job.status = 'expired' then
    raise exception 'that posting is no longer open';
  end if;

  if v_job.claimed_by is not null and v_job.claimed_by <> auth.uid() then
    raise exception 'another party has already claimed that posting';
  end if;

  update public.jobs
     set claimed_by = auth.uid(),
         claimed_at = now(),
         status = 'claimed'
   where id = v_job.id;

  return v_job.code;
end;
$$;

/* Gives a posting back. Only the party that took it, or an admin. */
create or replace function public.release_job(p_code text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.jobs%rowtype;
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

  if v_job.claimed_by is null then
    raise exception 'that posting is not claimed';
  end if;

  if v_job.claimed_by <> auth.uid() and not public.is_admin() then
    raise exception 'that posting was claimed by someone else';
  end if;

  update public.jobs
     set claimed_by = null,
         claimed_at = null,
         status = 'open'
   where id = v_job.id;

  return v_job.code;
end;
$$;

/* Every claim at once, for the DM's list. One call rather than one a row. */
create or replace function public.admin_claimants()
returns table (code text, email text)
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
    from public.jobs j
    join auth.users u on u.id = j.claimed_by;
end;
$$;

revoke all on function
  public.claim_job(text),
  public.release_job(text),
  public.admin_claimants()
from public;

grant execute on function
  public.claim_job(text),
  public.release_job(text),
  public.admin_claimants()
to authenticated;
