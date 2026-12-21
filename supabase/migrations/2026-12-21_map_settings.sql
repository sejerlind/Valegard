-- Whether the map draws the markers' names itself.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. Run it after 2026-12-21_map_markers.sql.
--
-- WHY THIS IS A ROW AND NOT A CONSTANT
--   This started as MAP_ART.hasPaintedNames in src/data/world.ts, which
--   meant the DM could set a marker to "named on the map" and nothing
--   happened, with no way to find out why or to change it. The whole
--   point of the markers moving into Postgres was that the DM shapes the
--   map without a deploy; the switch that decides whether any of it shows
--   belongs on the same side of the line.
--
--   It is one row, and the primary key is a boolean that must be true, so
--   a second one cannot be inserted. Cheaper to read than a settings
--   table keyed by name, and the column names say what they hold.

create table if not exists public.map_settings (
  /* One row, forever: `true` is the only value this key accepts. */
  id          boolean primary key default true check (id),

  /*
   * Off to begin with: the art shipped with every name painted on, and
   * turning this on over that art draws each name a second time. The
   * admin says so next to the switch.
   */
  draw_names  boolean not null default false,

  updated_at  timestamptz not null default now()
);

comment on table public.map_settings is
  'One row. Site-wide settings for the city map.';

comment on column public.map_settings.draw_names is
  'True once the art has no names on it and the map should draw its own.';

insert into public.map_settings (id) values (true) on conflict (id) do nothing;

alter table public.map_settings enable row level security;

-- Readable by the party, like the markers themselves: /world needs it to
-- know whether to draw anything.
drop policy if exists "Map settings are visible to members" on public.map_settings;
create policy "Map settings are visible to members"
  on public.map_settings
  for select
  to authenticated
  using (true);

drop policy if exists "Admins write map settings" on public.map_settings;
create policy "Admins write map settings"
  on public.map_settings
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
