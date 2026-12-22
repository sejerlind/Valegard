-- The city map's labels, as rows the DM edits from the website.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run.
--
-- WHY A TABLE AT ALL
--   Until now a place on the map existed twice: painted into
--   public/valegard-map-v2.webp as art, and typed again into
--   src/data/world.ts with hand-measured coordinates. Adding one meant
--   re-exporting the image and editing code, because a .webp cannot be
--   edited from an admin form. With the names out of the art and in here,
--   the DM adds a place by clicking where it goes.
--
-- WHO MAY READ
--   The party, and no one else. src/middleware.ts closes every page to
--   strangers, and says the real boundary is Postgres rather than the
--   gate — so this table is readable by authenticated only, like the rest
--   of the schema. Granting anon would have undone that: the map rows
--   would be fetchable with the public key by someone who cannot load the
--   page they are drawn on.
--
--   Within the party, a row with is_visible = false is the DM's alone —
--   a place the players have not found yet. The filter is in the policy
--   rather than in the page, so an unfound ruin is never delivered to a
--   player's browser at all, let alone sitting in the HTML.

create table if not exists public.map_markers (
  id          uuid primary key default gen_random_uuid(),
  /* Unique because the page renders an anchor per marker, id
     "entry-<slugified name>", and two elements may not share an id. */
  name        text not null unique,
  /* The parenthetical under the name — "Grand Temple", "Tavern". */
  note        text not null default '',
  kind        text not null check (kind in ('district', 'landmark', 'gate')),

  /* Percentages of the image, so a marker holds its place at every size
     the map is drawn at, from a phone to the expanded overlay. */
  x           numeric(5, 2) not null check (x >= 0 and x <= 100),
  y           numeric(5, 2) not null check (y >= 0 and y <= 100),

  /*
   * How much of the label the map draws by itself.
   *   always — name on the map at all times.
   *   hover  — a hit area only, named when pointed at or in the expanded
   *            view. The whole point: thirty names at once is legible on a
   *            desktop and mush on a 375px phone, so the DM decides which
   *            places carry the map and which wait to be found.
   */
  label       text not null default 'always'
                check (label in ('always', 'hover')),

  is_visible  boolean not null default true,
  sort_order  integer not null default 0,
  updated_at  timestamptz not null default now()
);

comment on table public.map_markers is
  'Labels on the Valegard map. Placed by the DM from /admin/map.';

create index if not exists map_markers_visible_idx
  on public.map_markers (is_visible);

alter table public.map_markers enable row level security;

-- ---------------------------------------------------------------------------
-- Who may read and write
-- ---------------------------------------------------------------------------

-- The map is common knowledge among the party, bar what the DM is holding.
drop policy if exists "Visible markers are public" on public.map_markers;
drop policy if exists "Markers are visible to members" on public.map_markers;
create policy "Markers are visible to members"
  on public.map_markers
  for select
  to authenticated
  using (is_visible or public.is_admin());

-- Shaping the map is the DM's, through the table: there is no rule about a
-- marker beyond the column checks above, so a function would add nothing.
drop policy if exists "Admins write markers" on public.map_markers;
create policy "Admins write markers"
  on public.map_markers
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- The map as it stands
-- ---------------------------------------------------------------------------

/*
 * The six districts, twenty-one landmarks and three gates that were in
 * src/data/world.ts, with the coordinates measured off the art. Districts
 * are named on the map always; the rest are revealed on hover, which is how
 * the page behaved before and keeps a crowded map readable.
 *
 * on conflict do nothing, so re-running this file never undoes a move the
 * DM has since made from the admin page.
 */
insert into public.map_markers (name, note, kind, x, y, label, sort_order)
values
  ('The Heights',              'Government · Nobility · Temples', 'district', 53.5, 29.8, 'always', 10),
  ('The Scholar''s Quarter',   'Learning · Research · Archives',  'district', 31.0, 36.8, 'always', 20),
  ('The Market Quarter',       'Trade · Food · People',           'district', 43.2, 46.6, 'always', 30),
  ('The Foundries',            'Industry · Craft · Production',   'district', 21.0, 51.6, 'always', 40),
  ('The Warrens',              'Homes · People · Opportunity',    'district', 68.9, 47.5, 'always', 50),
  ('The Expedition Quarter',   'Preparation · Departure · Discovery', 'district', 71.9, 68.4, 'always', 60),

  ('The High Spire',           'Grand Temple',     'landmark', 46.0, 12.7, 'hover', 100),
  ('The Citadel',              'City Hall',        'landmark', 64.3, 17.6, 'hover', 110),
  ('The Grand Library',        '',                 'landmark', 23.6, 23.5, 'hover', 120),
  ('The Gilded Stage',         'Theatre',          'landmark', 71.4, 28.0, 'hover', 130),
  ('The Collegium of Valegard', '',                'landmark', 37.3, 28.8, 'hover', 140),
  ('Museum of the Old World',  '',                 'landmark', 18.7, 31.4, 'hover', 150),
  ('The Scholar''s Rest',      'Tavern',           'landmark', 42.0, 36.1, 'hover', 160),
  ('The Rooftop Commons',      '',                 'landmark', 74.6, 42.0, 'hover', 170),
  ('The Emberworks',           'Smelters',         'landmark', 18.6, 42.9, 'hover', 180),
  ('The Great Market',         '',                 'landmark', 44.7, 51.0, 'hover', 190),
  ('The Foundry Bell',         '',                 'landmark', 18.8, 57.8, 'hover', 200),
  ('The Night Market',         '',                 'landmark', 45.6, 60.3, 'hover', 210),
  ('The Lantern Cellar',       'Performance',      'landmark', 76.6, 60.7, 'hover', 220),
  ('The Heartwell',            'Hospital',         'landmark', 55.3, 61.4, 'hover', 230),
  ('The Fighting Pits',        '',                 'landmark', 30.9, 63.5, 'hover', 240),
  ('The Skyworks',             'Airship Repairs',  'landmark', 89.3, 67.0, 'hover', 250),
  ('Saint Varis',              'Temple',           'landmark', 49.3, 69.9, 'hover', 260),
  ('The Deep Yards',           'Warehouses',       'landmark', 20.3, 70.3, 'hover', 270),
  ('The Wall of Names',        'Memorial',         'landmark', 58.7, 71.0, 'hover', 280),
  ('The Airship Docks',        '',                 'landmark', 88.4, 74.9, 'hover', 290),
  ('The Expedition Hall',      '',                 'landmark', 68.0, 75.4, 'hover', 300),

  ('The Dawn Gate',            'Main Gate',          'gate', 49.0, 95.8, 'hover', 400),
  ('The East Gate',            'Expeditions',        'gate', 95.7, 46.7, 'hover', 410),
  ('North Gate',               'Restricted Access',  'gate', 56.7,  3.0, 'hover', 420)
on conflict (name) do nothing;
