-- Valegard — job board schema + seed.
-- Run this in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run: it only adds what is missing and never overwrites a
-- posting you have edited.

create table if not exists public.jobs (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  title       text not null,
  job_type    text not null,
  client      text not null,
  destination text not null,
  threat      text not null default 'Unknown'
              check (threat in ('Unknown', 'Low', 'Moderate', 'High', 'Extreme')),
  reward      text not null,
  duration    text not null,
  summary     text,
  objectives  text[] not null default '{}',
  notice      text,
  status      text not null default 'open'
              check (status in ('open', 'claimed', 'completed', 'expired')),
  sort_order  integer not null default 0,
  is_visible  boolean not null default true,
  party_min   integer,
  party_max   integer,
  ring        integer,
  created_at  timestamptz not null default now()
);

-- Upgrade an existing table created before the visibility switch.
alter table public.jobs
  add column if not exists is_visible boolean not null default true;

alter table public.jobs
  add column if not exists party_min integer,
  add column if not exists party_max integer;

alter table public.jobs
  add column if not exists ring integer;

alter table public.jobs
  drop constraint if exists jobs_ring_check;

alter table public.jobs
  add constraint jobs_ring_check check (ring is null or ring between 1 and 5);

alter table public.jobs
  drop constraint if exists jobs_party_size_check;

alter table public.jobs
  add constraint jobs_party_size_check check (
    (party_min is null or party_min between 1 and 12)
    and (party_max is null or party_max between 1 and 12)
    and (party_min is null or party_max is null or party_min <= party_max)
  );

comment on column public.jobs.is_visible is
  'DM switch. false keeps a drafted posting off the public board.';
comment on column public.jobs.party_min is
  'Recommended party size, lower end. Null means unspecified.';
comment on column public.jobs.party_max is
  'Recommended party size, upper end. Null means unspecified.';
comment on column public.jobs.ring is
  'Distance band beyond the Barrier: 1 nearest the city, 5 furthest out. Null means unspecified.';

create index if not exists jobs_status_idx on public.jobs (status);
create index if not exists jobs_sort_idx on public.jobs (sort_order, code);
create index if not exists jobs_visible_idx on public.jobs (is_visible);
create index if not exists jobs_ring_idx on public.jobs (ring);

-- The board is public to read and locked for writes. Hidden postings are
-- filtered in the policy itself, so a drafted job is never served to the
-- browser even though the publishable key is public.
alter table public.jobs enable row level security;

drop policy if exists "Job board is publicly readable" on public.jobs;
create policy "Job board is publicly readable"
  on public.jobs
  for select
  to anon, authenticated
  using (is_visible);

-- ---------------------------------------------------------------------------
-- Seed postings
--
-- `do nothing` on conflict: re-running this never clobbers your edits. To
-- reset a posting back to the seed text, delete its row and run this again.
-- ---------------------------------------------------------------------------

insert into public.jobs
  (code, title, job_type, client, destination, threat, reward, duration, summary, objectives, notice, status, sort_order, is_visible, party_min, party_max, ring)
values
  ('J-01', 'The Hollow Mill', 'Survey', 'Cartographers'' Rest', 'Thornfall Basin', 'Low',
   '150 gp + mapping bonus', '2 days',
   'An old grain mill sits at the head of the basin, still turning with no river to drive it. The Rest wants it on the map before anyone else claims the site.',
   array[
     'Chart the approach from the drop point',
     'Sketch the mill interior and its mechanism',
     'Recover any ledgers or markings left by the millers'
   ],
   'HANDLE WITH CARE — MAPS RETURN TO THE REST', 'open', 10, true, 3, 4, 1),

  ('J-02', 'Ashfield Harvest', 'Gathering', 'Guild of Alchemical Arts', 'Cinderwood Flats', 'Moderate',
   '200 gp + one third of yield', '3 days',
   'Embercap blooms only in the weeks after the Cinderwood burns, and the burn was a fortnight ago. Cut, do not pull — the Guild pays by intact stem.',
   array[
     'Harvest no fewer than forty intact embercap stems',
     'Keep the crop dry and out of direct sun',
     'Note any second growth for the Guild''s records'
   ],
   'PERISHABLE — DELIVER WITHIN FOUR DAYS', 'open', 20, true, 3, 5, 1),

  ('J-03', 'Signal from Dunmoor', 'Recovery', 'Barrier Watch', 'Dunmoor Relay', 'Moderate',
   '400 gp', '4 days',
   'The Dunmoor relay has been dark for eleven years. Three nights ago it began transmitting again — the same four tones, every hour. The Watch wants to know what is pressing the key.',
   array[
     'Reach the relay tower and establish what is transmitting',
     'Recover the station log if it survives',
     'Do not answer the signal'
   ],
   'REPORT TO THE WATCH BEFORE SPEAKING OF IT', 'open', 30, true, 4, 4, 2),

  ('J-04', 'Something in the Deep Cut', 'Hunt', 'Private — name sealed', 'Deep Cut Mine', 'High',
   '900 gp + salvage rights', '5 days',
   'Two crews went down the Deep Cut this season. One came back, short four hands, and will not say what took them. The client wants the thing dead and will not be named on the tag.',
   array[
     'Descend to the third gallery',
     'Destroy whatever is nesting there',
     'Bring back proof the client will recognise'
   ],
   'HAZARD PAY INCLUDED — NO REFUND ON LOST GEAR', 'open', 40, true, 4, 6, 3),

  ('J-05', 'Pilgrimage to the Pale Chapel', 'Escort', 'Order of the Second Dawn', 'The Pale Chapel', 'Moderate',
   '300 gp + a boon of the Order', '6 days',
   'Four pilgrims, one relic, and a chapel that has stood empty since before the Barrier. The Order asks only that all four walk back through the gate.',
   array[
     'Escort the pilgrims on foot from the drop point',
     'Hold the chapel through the night of the vigil',
     'Return every pilgrim to Valegard'
   ],
   'ESCORT CONTRACT — CLAIMED', 'claimed', 50, true, 4, 5, 2),

  ('J-06', 'The Sunken Vault', 'Extraction', 'Valegard Antiquities', 'Lake Mirrow', 'Extreme',
   '2,000 gp, paid on delivery', '8 days',
   'A pre-Barrier vault lies under forty feet of still water. Antiquities has the key. They do not have anyone willing to carry it down.',
   array[
     'Reach the vault door beneath Lake Mirrow',
     'Open it with the key provided — no other method',
     'Extract the contents intact, whatever they are'
   ],
   'EXTREME HAZARD — NO RECOVERY OF REMAINS', 'open', 60, true, 5, 6, 4),

  -- Drafted, not on the board. Flip is_visible to true when the party is ready.
  ('J-07', 'The Long Dark Below', 'Expedition', 'Unspoken', 'Beneath the Barrier', 'Extreme',
   'To be negotiated', 'Unknown',
   'A draft posting. It will not appear on the board until is_visible is set to true.',
   array['Hidden until the DM says otherwise'],
   'NOT YET POSTED', 'open', 70, false, 4, 6, 5)

on conflict (code) do nothing;
