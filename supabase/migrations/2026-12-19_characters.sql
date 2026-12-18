-- A character for each player, so the board names people by who they are
-- playing rather than by their account.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- Ordinary row level security here, not the security definer functions the
-- rest of this schema leans on: the row IS the unit of ownership, so
-- "your own row" expresses the rule exactly. A player may write their
-- character and nobody else's.

create table if not exists public.characters (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  name          text not null,
  class         text,
  level         integer check (level is null or level between 1 and 20),
  ancestry      text,
  /* The numeric id from a D&D Beyond sheet URL, when they have one. */
  dndbeyond_id  bigint,
  updated_at    timestamptz not null default now()
);

comment on table public.characters is
  'One character per account. Readable by every member so parties can name each other.';

alter table public.characters enable row level security;

-- Everyone signed in can read every character: that is what lets a party
-- list say "Thorin and Mazira" instead of two email fragments.
drop policy if exists "Characters are visible to members" on public.characters;
create policy "Characters are visible to members"
  on public.characters
  for select
  to authenticated
  using (true);

drop policy if exists "A player writes their own character" on public.characters;
create policy "A player writes their own character"
  on public.characters
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "A player changes their own character" on public.characters;
create policy "A player changes their own character"
  on public.characters
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "A player removes their own character" on public.characters;
create policy "A player removes their own character"
  on public.characters
  for delete
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Party names
-- ---------------------------------------------------------------------------

/*
 * Replaces the email-fragment version. A character name when there is one,
 * otherwise the part of the address before the @, so a party that has not
 * filled anything in still reads sensibly.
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

  select coalesce(
           array_agg(
             coalesce(nullif(trim(c.name), ''), split_part(u.email, '@', 1))
             order by s.created_at
           ),
           '{}'
         )
    into v_names
    from public.job_signups s
    join public.jobs j on j.id = s.job_id
    join auth.users u on u.id = s.user_id
    left join public.characters c on c.user_id = s.user_id
   where j.code ilike p_code;

  return v_names;
end;
$$;

/* The DM's list: character name and the address behind it. */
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
  select
    j.code,
    case
      when nullif(trim(c.name), '') is null then u.email::text
      else c.name || ' (' || u.email || ')'
    end
    from public.job_signups s
    join public.jobs j on j.id = s.job_id
    join auth.users u on u.id = s.user_id
    left join public.characters c on c.user_id = s.user_id
   order by j.code, s.created_at;
end;
$$;
