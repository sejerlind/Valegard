-- Adds a recommended party size to job postings.
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. It only adds what is missing, and only fills values that
-- are still empty, so postings you have edited are left alone.

alter table public.jobs
  add column if not exists party_min integer,
  add column if not exists party_max integer;

comment on column public.jobs.party_min is
  'Recommended party size, lower end. Null means unspecified.';
comment on column public.jobs.party_max is
  'Recommended party size, upper end. Null means unspecified.';

-- Sane bounds, and the range must not be backwards. Either end may be null.
alter table public.jobs
  drop constraint if exists jobs_party_size_check;

alter table public.jobs
  add constraint jobs_party_size_check check (
    (party_min is null or party_min between 1 and 12)
    and (party_max is null or party_max between 1 and 12)
    and (party_min is null or party_max is null or party_min <= party_max)
  );

-- Fill the seeded postings, leaving anything you have already set.
update public.jobs set party_min = 3, party_max = 4
  where code = 'J-01' and party_min is null and party_max is null;
update public.jobs set party_min = 3, party_max = 5
  where code = 'J-02' and party_min is null and party_max is null;
update public.jobs set party_min = 4, party_max = 4
  where code = 'J-03' and party_min is null and party_max is null;
update public.jobs set party_min = 4, party_max = 6
  where code = 'J-04' and party_min is null and party_max is null;
update public.jobs set party_min = 4, party_max = 5
  where code = 'J-05' and party_min is null and party_max is null;
update public.jobs set party_min = 5, party_max = 6
  where code = 'J-06' and party_min is null and party_max is null;
update public.jobs set party_min = 4, party_max = 6
  where code = 'J-07' and party_min is null and party_max is null;
