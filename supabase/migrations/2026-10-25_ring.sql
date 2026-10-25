-- Adds the ring: how far beyond the Barrier a posting sends the party.
-- Ring 1 sits closest to the city, Ring 5 is the furthest out.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. It only adds what is missing, and only fills values that
-- are still empty, so postings you have edited are left alone.
--
-- The ring NAMES are not stored here. They live in src/data/rings.ts,
-- because they are lore rather than per-posting data.

alter table public.jobs
  add column if not exists ring integer;

comment on column public.jobs.ring is
  'Distance band beyond the Barrier: 1 nearest the city, 5 furthest out. Null means unspecified.';

alter table public.jobs
  drop constraint if exists jobs_ring_check;

alter table public.jobs
  add constraint jobs_ring_check check (ring is null or ring between 1 and 5);

create index if not exists jobs_ring_idx on public.jobs (ring);

-- Fill the seeded postings, leaving anything you have already set.
update public.jobs set ring = 1 where code = 'J-01' and ring is null;
update public.jobs set ring = 1 where code = 'J-02' and ring is null;
update public.jobs set ring = 2 where code = 'J-03' and ring is null;
update public.jobs set ring = 3 where code = 'J-04' and ring is null;
update public.jobs set ring = 2 where code = 'J-05' and ring is null;
update public.jobs set ring = 4 where code = 'J-06' and ring is null;
update public.jobs set ring = 5 where code = 'J-07' and ring is null;
