-- A delver's service record: every job they were actually on, how it went
-- for them, and what it paid.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. Run it after 2026-12-19_skill_tree.sql.
--
-- WHY A TABLE OF ITS OWN
--   job_signups cannot be the record. A row there is deleted the moment a
--   player leaves a posting, and deleting a posting takes its signups with
--   it. So the log copies what it needs — code, title, destination, ring,
--   threat — and keeps standing when the posting is gone.
--
-- HOW A LINE APPEARS
--   Marking a posting `completed` on /admin writes one line per delver who
--   was signed up to it. Backing out before it ran leaves no trace. The DM
--   can add, reword or remove a line by hand afterwards.

create table if not exists public.job_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  /* The posting while it exists; null once it is deleted. */
  job_id      uuid references public.jobs (id) on delete set null,
  /* Copied, so the line survives the posting. */
  job_code    text not null,
  job_title   text not null,
  destination text,
  ring        integer,
  threat      text,
  outcome     text not null default 'returned'
              check (outcome in ('returned', 'failed', 'died', 'withdrew')),
  note        text,
  /* When they went, not when the row was written. */
  happened_at timestamptz not null default now(),
  recorded_by uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  /*
   * One line per delver per posting. Nulls do not collide in Postgres, so
   * hand-written lines for deleted postings never clash with each other.
   */
  unique (user_id, job_id)
);

comment on table public.job_log is
  'A delver''s service record. One line per job they were on, written when the DM completes it.';
comment on column public.job_log.job_id is
  'The posting, while it exists. Null once deleted — the copied fields carry the line.';

create index if not exists job_log_user_idx
  on public.job_log (user_id, happened_at desc);

alter table public.job_log enable row level security;

/*
 * A record is readable by the party, the way characters and craft levels
 * are: who has been to the Deep Cut is exactly the sort of thing a party
 * forming up wants to know. Only an admin writes one.
 */
drop policy if exists "Records are visible to members" on public.job_log;
create policy "Records are visible to members"
  on public.job_log for select to authenticated using (true);

drop policy if exists "Admins write records" on public.job_log;
create policy "Admins write records"
  on public.job_log for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Completing a posting writes the lines
-- ---------------------------------------------------------------------------

/*
 * Fires when a posting turns `completed` and not on any later edit of it,
 * so re-saving a finished posting does not write the lines twice. The
 * unique constraint is the belt to that pair of braces: reopening a job
 * and completing it again adds nothing.
 *
 * security definer because job_log is behind row level security and this
 * runs inside an admin's ordinary update of the jobs table.
 */
create or replace function public.log_completed_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'completed' and coalesce(old.status, '') <> 'completed' then
    insert into public.job_log (
      user_id, job_id, job_code, job_title, destination, ring, threat,
      happened_at, recorded_by
    )
    select
      s.user_id, new.id, new.code, new.title, new.destination, new.ring,
      new.threat, now(), auth.uid()
      from public.job_signups s
     where s.job_id = new.id
    on conflict (user_id, job_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists jobs_log_completion on public.jobs;
create trigger jobs_log_completion
  after update of status on public.jobs
  for each row
  execute function public.log_completed_job();

-- ---------------------------------------------------------------------------
-- Payouts can name the job they were for
-- ---------------------------------------------------------------------------

alter table public.delver_ledger
  add column if not exists job_id uuid references public.jobs (id) on delete set null;

comment on column public.delver_ledger.job_id is
  'The posting this payout was for, when it was for one. Null for anything else.';

create index if not exists delver_ledger_job_idx
  on public.delver_ledger (job_id) where job_id is not null;

/*
 * Replaces the three-argument version from 2026-12-19_skill_tree.sql rather
 * than sitting beside it, so there is one definition to reason about. If you
 * ever re-run that file, run this one after it.
 */
drop function if exists public.award_gold(uuid, integer, text);

create or replace function public.award_gold(
  p_user   uuid,
  p_delta  integer,
  p_reason text,
  p_job_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance integer;
begin
  if not public.is_admin() then
    raise exception 'only the DM awards gold';
  end if;

  if p_delta = 0 then
    raise exception 'nothing to award';
  end if;

  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say what it is for';
  end if;

  insert into public.delver_ledger (user_id, delta, reason, job_id, created_by)
  values (p_user, p_delta, trim(p_reason), p_job_id, auth.uid());

  select coalesce(sum(delta), 0) into v_balance
    from public.delver_ledger where user_id = p_user;

  return v_balance;
end;
$$;

revoke all on function public.award_gold(uuid, integer, text, uuid) from public;
grant execute on function public.award_gold(uuid, integer, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Writing a line by hand
-- ---------------------------------------------------------------------------

/*
 * For the job that was not on the board, the player who joined halfway, or
 * the one the trigger could not know about. Copies the posting's details
 * the same way the trigger does.
 */
create or replace function public.add_job_log(
  p_user        uuid,
  p_job_id      uuid,
  p_outcome     text default 'returned',
  p_note        text default null,
  p_happened_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.jobs%rowtype;
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'only the DM writes a record';
  end if;

  select * into v_job from public.jobs where id = p_job_id;
  if not found then
    raise exception 'no such posting';
  end if;

  insert into public.job_log (
    user_id, job_id, job_code, job_title, destination, ring, threat,
    outcome, note, happened_at, recorded_by
  )
  values (
    p_user, v_job.id, v_job.code, v_job.title, v_job.destination, v_job.ring,
    v_job.threat, p_outcome, nullif(trim(coalesce(p_note, '')), ''),
    coalesce(p_happened_at, now()), auth.uid()
  )
  on conflict (user_id, job_id) do update
     set outcome = excluded.outcome,
         note = coalesce(excluded.note, job_log.note)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.add_job_log(uuid, uuid, text, text, timestamptz) from public;
grant execute on function public.add_job_log(uuid, uuid, text, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- The DM's view
-- ---------------------------------------------------------------------------

/*
 * Every line, with who it belongs to and what that job paid them. Addresses
 * come from auth.users, which no policy can reach, so this runs as the owner
 * and checks is_admin() itself.
 */
create or replace function public.admin_job_log()
returns table (
  id          uuid,
  user_id     uuid,
  delver      text,
  job_id      uuid,
  job_code    text,
  job_title   text,
  destination text,
  outcome     text,
  note        text,
  paid        integer,
  happened_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
  select
    l.id,
    l.user_id,
    coalesce(nullif(trim(c.name), ''), split_part(u.email, '@', 1)),
    l.job_id,
    l.job_code,
    l.job_title,
    l.destination,
    l.outcome,
    l.note,
    coalesce((select sum(g.delta)::integer from public.delver_ledger g
               where g.user_id = l.user_id
                 and g.job_id = l.job_id
                 and g.delta > 0), 0),
    l.happened_at
    from public.job_log l
    join auth.users u on u.id = l.user_id
    left join public.characters c on c.user_id = l.user_id
   order by l.happened_at desc;
end;
$$;

revoke all on function public.admin_job_log() from public;
grant execute on function public.admin_job_log() to authenticated;

-- ---------------------------------------------------------------------------
-- Backfill
--
-- Postings already marked completed happened before this table existed, so
-- the trigger never saw them. This writes their lines once.
-- ---------------------------------------------------------------------------

insert into public.job_log (
  user_id, job_id, job_code, job_title, destination, ring, threat, happened_at
)
select
  s.user_id, j.id, j.code, j.title, j.destination, j.ring, j.threat,
  coalesce(s.created_at, now())
  from public.job_signups s
  join public.jobs j on j.id = s.job_id
 where j.status = 'completed'
on conflict (user_id, job_id) do nothing;

-- ---------------------------------------------------------------------------
-- Check afterwards
--
--   select l.job_code, l.outcome, u.email
--     from public.job_log l join auth.users u on u.id = l.user_id
--    order by l.happened_at desc;
-- ---------------------------------------------------------------------------
