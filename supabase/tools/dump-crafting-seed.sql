-- Writes the crafting data back out as a seed file.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- The database is the source of truth for resources and recipes — they are
-- edited on /admin/crafting, not here — so this is how you get a local copy
-- back if you lose the one in supabase/private/. Each query returns one text
-- cell: copy it into that file.
--
-- Reads only. Nothing here changes a row.
--
-- The output is `on conflict do nothing`, like the original seed, so running
-- the result against a populated database is a no-op rather than a reset.
--
-- Derived columns are left out on purpose: recipes.base_xp is generated, and
-- ingredient value, highest material tier and craft requirement live in the
-- recipe_costs view. created_at and updated_at are left to their defaults.
--
-- %L quotes every value and renders a null as NULL, so apostrophes in names
-- like Cartographers' Wax come back exactly as they went in.

-- ---------------------------------------------------------------------------
-- 1 of 3 — resources
-- ---------------------------------------------------------------------------

select
  'insert into public.resources' || E'\n' ||
  '  (id, name, tier, family, rarity, base_value, properties, known_sources,'
    || ' primary_uses, weight, notes, state)' || E'\n' ||
  'values' || E'\n' ||
  string_agg(
    format('  (%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L)',
           id, name, tier, family, rarity, base_value, properties,
           known_sources, primary_uses, weight, notes, state),
    E',\n' order by id) || E'\n' ||
  'on conflict (id) do nothing;' as resources_seed
from public.resources;

-- ---------------------------------------------------------------------------
-- 2 of 3 — recipes
--
-- Must run after the resources insert: output_resource_id points at one.
-- ---------------------------------------------------------------------------

select
  'insert into public.recipes' || E'\n' ||
  '  (id, name, profession, tier, sale_value, category, effect, known,'
    || ' required_facility, required_site, weight, notes, output_resource_id)' || E'\n' ||
  'values' || E'\n' ||
  string_agg(
    format('  (%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L)',
           id, name, profession, tier, sale_value, category, effect, known,
           required_facility, required_site, weight, notes, output_resource_id),
    E',\n' order by id) || E'\n' ||
  'on conflict (id) do nothing;' as recipes_seed
from public.recipes;

-- ---------------------------------------------------------------------------
-- 3 of 3 — ingredient lines
--
-- Must run last: every line references both a recipe and a resource.
-- ---------------------------------------------------------------------------

select
  'insert into public.recipe_ingredients' || E'\n' ||
  '  (recipe_id, slot, resource_id, quantity)' || E'\n' ||
  'values' || E'\n' ||
  string_agg(
    format('  (%L, %L, %L, %L)', recipe_id, slot, resource_id, quantity),
    E',\n' order by recipe_id, slot) || E'\n' ||
  'on conflict (recipe_id, slot) do nothing;' as ingredients_seed
from public.recipe_ingredients;

-- ---------------------------------------------------------------------------
-- A count to check the copy against, before you trust it
-- ---------------------------------------------------------------------------

select
  (select count(*) from public.resources)           as resources,
  (select count(*) from public.recipes)             as recipes,
  (select count(*) from public.recipe_ingredients)  as ingredient_lines;

-- If the SQL editor truncates a cell rather than copying it whole, export the
-- three tables as CSV from Table Editor -> ... -> Export instead; the counts
-- above are what the export should match.
