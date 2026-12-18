-- Closes the board to the public: only signed-in accounts may read it.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- RUN THIS LAST, after the site is deployed with the matching code.
-- Between running it and that deploy, the job board would fall back to the
-- bundled example postings, because the publishable key stops being able
-- to read the table.
--
-- Accounts are created by you, in Authentication -> Users. Leave public
-- signups off, or anyone could make themselves an account and read the
-- board, which is the thing this is closing.

-- The old policy allowed anon as well. Reading now requires an account;
-- is_visible still hides drafts, and the separate admin policy still lets
-- an admin see everything.
drop policy if exists "Job board is publicly readable" on public.jobs;
drop policy if exists "Job board is readable by members" on public.jobs;

create policy "Job board is readable by members"
  on public.jobs
  for select
  to authenticated
  using (is_visible);

comment on table public.jobs is
  'Expedition postings. Readable by any signed-in account; only admins may write.';

-- ---------------------------------------------------------------------------
-- Check afterwards
--
-- With the publishable key alone this should now return no rows:
--
--   curl "https://bacxcmliegiyjkrtuqxo.supabase.co/rest/v1/jobs?select=code" \
--     -H "apikey: <publishable key>"
--
-- and the same request with a signed-in user's token should return the
-- visible postings.
-- ---------------------------------------------------------------------------
