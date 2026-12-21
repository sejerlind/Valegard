-- The crafting engine out of the workbook and into Postgres: resources,
-- recipes and the ingredients that join them.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. Run it after 2026-12-19_skill_tree.sql, which creates the
-- skill_branches table the professions here point at. The rows themselves
-- come next, in 2026-12-20_crafting_seed.sql — which is NOT in this
-- repository, because the policies below make these three tables the DM's
-- alone to read and a copy of their rows on GitHub would undo that. It is
-- gitignored under supabase/private/; see the README there.
--
-- WHAT IS NOT STORED
--   Three of the workbook's columns are arithmetic over the others, and
--   every one of its 411 recipes agrees with the formula exactly:
--
--     Ingredient Value      = sum(quantity x resource base value)
--     Highest Material Tier = max(ingredient tier)
--     Craft Requirement     = max(recipe tier, highest material tier)
--
--   So they live in the recipe_costs view below rather than in columns.
--   In a sheet a stored total drifts the moment a price is edited; here it
--   cannot, because there is nothing to forget to update. Base XP is the
--   same story: 01 Rules says Recipe Tier x 5, so it is a generated column.
--
-- DM ONLY, UNTIL SHARED
--   Nothing here is readable by a player as this file leaves it.
--   2026-12-20_recipe_visibility.sql adds the one way out: the DM names
--   the players who may see a recipe, or opens it to the whole party, and
--   its ingredients and their materials follow it out. Run that file too,
--   or the crafting pages stay the DM's alone.

-- ---------------------------------------------------------------------------
-- Keeping updated_at honest
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Resources
-- ---------------------------------------------------------------------------

create table if not exists public.resources (
  id            text primary key check (id ~ '^MAT[0-9]+$'),
  name          text not null,
  tier          integer not null check (tier between 1 and 10),
  family        text not null,
  rarity        text not null,
  /* The stable value a trader would name, before familiarity or quality. */
  base_value    numeric(10, 2) not null default 0 check (base_value >= 0),
  properties    text,
  known_sources text,
  primary_uses  text,
  weight        numeric(8, 2) check (weight is null or weight >= 0),
  notes         text,
  /* 01 Rules: raw resources may be refined once, and no further. */
  state         text not null default 'Raw' check (state in ('Raw', 'Processed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.resources is
  'Every material in the campaign. The single resource database 01 Rules calls for.';
comment on column public.resources.base_value is
  'Stable value in gp. Ingredient costs are summed from this, so editing it reprices every recipe that uses it.';

create index if not exists resources_tier_idx on public.resources (tier);
create index if not exists resources_family_idx on public.resources (family);
create index if not exists resources_name_idx on public.resources (name);

drop trigger if exists resources_touch on public.resources;
create trigger resources_touch before update on public.resources
  for each row execute function public.touch_updated_at();

alter table public.resources enable row level security;

-- ---------------------------------------------------------------------------
-- Recipes
-- ---------------------------------------------------------------------------

create table if not exists public.recipes (
  id                 text primary key check (id ~ '^REC[0-9]+$'),
  name               text not null,
  /* The six crafting professions, as the skill tree already names them. */
  profession         text not null references public.skill_branches (key),
  tier               integer not null check (tier between 1 and 10),
  sale_value         numeric(10, 2) check (sale_value is null or sale_value >= 0),
  category           text not null,
  effect             text,
  /* Whether the party has the recipe. Party-wide, as identification is. */
  known              boolean not null default false,
  required_facility  text,
  /* Some refining can only happen out in the world. Null for most. */
  required_site      text,
  weight             numeric(8, 2) check (weight is null or weight >= 0),
  notes              text,
  /* Refining recipes produce a resource; most recipes produce an item. */
  output_resource_id text references public.resources (id) on delete set null,
  /* 01 Rules: Craft XP = Recipe Tier x 5, before quality bonuses. */
  base_xp            integer generated always as (tier * 5) stored,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.recipes is
  'Everything that can be crafted. Ingredient cost and craft requirement are derived — see recipe_costs.';
comment on column public.recipes.base_xp is
  'Recipe tier x 5, per 01 Rules. Generated: there is no way to set it wrong.';

create index if not exists recipes_profession_idx on public.recipes (profession, tier);
create index if not exists recipes_category_idx on public.recipes (category);
create index if not exists recipes_name_idx on public.recipes (name);
create index if not exists recipes_known_idx on public.recipes (known);

drop trigger if exists recipes_touch on public.recipes;
create trigger recipes_touch before update on public.recipes
  for each row execute function public.touch_updated_at();

alter table public.recipes enable row level security;

-- ---------------------------------------------------------------------------
-- What goes into a recipe
-- ---------------------------------------------------------------------------

/*
 * The workbook gives each recipe three ingredient columns, because a sheet
 * has to decide on a number of columns. A table does not: `slot` only
 * orders them, and a recipe may have as many as it needs. Nothing in
 * 01 Rules caps it at three.
 *
 * A resource may not appear twice in one recipe — that is two quantities of
 * the same thing, which is one line with a bigger number. Nine of the
 * workbook's recipes did exactly that, reading "4 × Clear Quartz; 3 × Clear
 * Quartz"; the seed merges them into one line of seven, and every derived
 * number comes out the same, because each of them is a sum.
 */
create table if not exists public.recipe_ingredients (
  recipe_id   text not null references public.recipes (id) on delete cascade,
  slot        smallint not null check (slot >= 1),
  /* restrict, not cascade: deleting a resource in use should be refused. */
  resource_id text not null references public.resources (id) on delete restrict,
  quantity    integer not null check (quantity > 0),
  primary key (recipe_id, slot),
  unique (recipe_id, resource_id)
);

comment on table public.recipe_ingredients is
  'One line per ingredient. Slot orders them; a recipe may have more than the workbook''s three.';

create index if not exists recipe_ingredients_resource_idx
  on public.recipe_ingredients (resource_id);

alter table public.recipe_ingredients enable row level security;

-- ---------------------------------------------------------------------------
-- The derived numbers
-- ---------------------------------------------------------------------------

/*
 * security_invoker so the view answers with the caller's own permissions
 * rather than its owner's. Without it a view is a hole straight through the
 * policies on the tables beneath it.
 */
create or replace view public.recipe_costs
  with (security_invoker = true)
as
select
  r.id as recipe_id,
  coalesce(sum(i.quantity * s.base_value), 0)::numeric(10, 2) as ingredient_value,
  coalesce(max(s.tier), 0) as highest_material_tier,
  greatest(r.tier, coalesce(max(s.tier), 0)) as craft_requirement,
  /* "4 × Copper Ore; 3 × Tin Ore", as the workbook wrote it. */
  string_agg(i.quantity || ' × ' || s.name, '; ' order by i.slot) as ingredient_summary,
  count(i.*) as ingredient_count
  from public.recipes r
  left join public.recipe_ingredients i on i.recipe_id = r.id
  left join public.resources s on s.id = i.resource_id
 group by r.id, r.tier;

comment on view public.recipe_costs is
  'Ingredient value, highest material tier, craft requirement and summary, computed rather than stored.';

-- ---------------------------------------------------------------------------
-- Who may read and write
--
-- The DM alone. These are the campaign's working notes: a player reading
-- the resource table would learn the true name and value of things their
-- character has never identified, which 01 Rules makes a thing to be
-- earned.
--
-- 2026-12-20_recipe_visibility.sql adds policies beside these three, for
-- the recipes the DM has chosen to share. Permissive policies are ORed,
-- so these keep giving the DM everything.
-- ---------------------------------------------------------------------------

drop policy if exists "Resources are the DM's" on public.resources;
create policy "Resources are the DM's"
  on public.resources for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Recipes are the DM's" on public.recipes;
create policy "Recipes are the DM's"
  on public.recipes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Ingredients are the DM's" on public.recipe_ingredients;
create policy "Ingredients are the DM's"
  on public.recipe_ingredients for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Rewriting a recipe's ingredients
-- ---------------------------------------------------------------------------

/*
 * Editing the ingredient lines means replacing them, and replacing them is
 * a delete and an insert. Done from the browser as two requests, a refused
 * insert would leave the recipe with no ingredients at all — and the
 * screen would look like it had simply saved. A function body is one
 * transaction, so a bad line rolls the delete back with it.
 *
 * Slot is the position in the array, so reordering the lines on screen is
 * all it takes to reorder them in the recipe.
 */
create or replace function public.set_recipe_ingredients(
  p_recipe_id text,
  p_lines     jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'only the DM edits a recipe';
  end if;

  if not exists (select 1 from public.recipes where id = p_recipe_id) then
    raise exception 'no recipe called %', p_recipe_id;
  end if;

  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'ingredients must be an array';
  end if;

  delete from public.recipe_ingredients where recipe_id = p_recipe_id;

  insert into public.recipe_ingredients (recipe_id, slot, resource_id, quantity)
  select
    p_recipe_id,
    line.ord,
    line.value ->> 'resource_id',
    (line.value ->> 'quantity')::integer
    from jsonb_array_elements(p_lines) with ordinality as line(value, ord);

  select count(*) into v_count
    from public.recipe_ingredients where recipe_id = p_recipe_id;

  return v_count;
end;
$$;

revoke all on function public.set_recipe_ingredients(text, jsonb) from public;
grant execute on function public.set_recipe_ingredients(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Check afterwards
--
--   select count(*) from public.resources;          -- 180 after the seed
--   select count(*) from public.recipes;            -- 411
--   select count(*) from public.recipe_ingredients; -- 1050
--
--   select r.name, c.ingredient_value, c.craft_requirement, c.ingredient_summary
--     from public.recipes r join public.recipe_costs c on c.recipe_id = r.id
--    order by r.id limit 5;
-- ---------------------------------------------------------------------------
