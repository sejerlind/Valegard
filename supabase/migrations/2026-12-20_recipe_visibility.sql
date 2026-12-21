-- Who may see a recipe. Until the DM says otherwise, nobody but the DM.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. Run it after 2026-12-20_crafting_tables.sql, which this
-- widens: that file closed resources, recipes and ingredients to everyone
-- but the DM, and this reopens them one recipe at a time.
--
-- THE RULE
--   A recipe is readable by a player when the DM has either named them a
--   viewer of it, or opened it to the whole party. Neither, which is the
--   default on every existing row and every new one, means the DM alone.
--   Writes do not move: the DM is still the only one who may change a
--   recipe, its ingredients or who can see it.
--
-- WHAT COMES WITH A SHARED RECIPE
--   Its ingredient lines, and the resources those lines name. A recipe
--   whose materials are hidden is a list of blanks, so visibility flows
--   down the ingredients rather than being set twice. Nothing flows the
--   other way: a resource no shared recipe uses stays the DM's.
--
--   This is why it is per recipe and not per resource. A material becomes
--   readable because something the party may read is made of it, which is
--   also when its true name has stopped being a secret.
--
-- NOT THE SAME AS `known`
--   recipes.known is the fiction: the party has the recipe in hand. What
--   is below is the website: whose screen it appears on. The DM may well
--   set both together, but a recipe can be shown to one player who is
--   researching it long before the party knows it.

-- ---------------------------------------------------------------------------
-- The whole-party switch
-- ---------------------------------------------------------------------------

alter table public.recipes
  add column if not exists shared_with_all boolean not null default false;

comment on column public.recipes.shared_with_all is
  'True shows the recipe to every signed-in player. False leaves it to the named viewers, and to nobody if there are none.';

create index if not exists recipes_shared_idx on public.recipes (shared_with_all);

-- ---------------------------------------------------------------------------
-- The named viewers
-- ---------------------------------------------------------------------------

/*
 * One row per player per recipe. A table rather than an array column on
 * recipes: a departing account should take its grants with it, and a
 * foreign key does that where an array of ids would quietly keep them.
 */
create table if not exists public.recipe_viewers (
  recipe_id  text not null references public.recipes (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  /* The DM who shared it. Kept for the audit, not read by the site. */
  granted_by uuid references auth.users (id) on delete set null,
  primary key (recipe_id, user_id)
);

comment on table public.recipe_viewers is
  'Players the DM has shown a recipe to. Empty, with shared_with_all false, means the DM alone.';

create index if not exists recipe_viewers_user_idx on public.recipe_viewers (user_id);

alter table public.recipe_viewers enable row level security;

-- ---------------------------------------------------------------------------
-- Asking the question without opening the table
-- ---------------------------------------------------------------------------

/*
 * The policy on recipes has to consult recipe_viewers, and a policy that
 * queries a table runs into that table's own policies. security definer
 * steps around it the way is_admin() does, and pins search_path so the
 * body cannot be redirected by the caller.
 */
create or replace function public.recipe_shared_with_me(p_recipe_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.recipe_viewers
     where recipe_id = p_recipe_id
       and user_id = auth.uid()
  );
$$;

revoke all on function public.recipe_shared_with_me(text) from public;
grant execute on function public.recipe_shared_with_me(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Who may read what, now
--
-- Each of these sits alongside the DM's policy from the tables migration
-- rather than replacing it: permissive policies are ORed, so the DM keeps
-- the whole database and a player gains exactly what has been shared.
-- ---------------------------------------------------------------------------

drop policy if exists "Players read the recipes shared with them" on public.recipes;
create policy "Players read the recipes shared with them"
  on public.recipes
  for select
  to authenticated
  using (shared_with_all or public.recipe_shared_with_me(id));

/*
 * Ingredients follow the recipe exactly: this exists() is itself filtered
 * by the policy above, so the line is readable precisely when the recipe
 * it belongs to is. There is no second rule to keep in step with the
 * first, which is the point of writing it this way.
 */
drop policy if exists "Players read the ingredients of a shared recipe"
  on public.recipe_ingredients;
create policy "Players read the ingredients of a shared recipe"
  on public.recipe_ingredients
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.recipes r
       where r.id = recipe_ingredients.recipe_id
    )
  );

/* And resources follow the ingredients, one further step down the chain. */
drop policy if exists "Players read the resources a shared recipe uses"
  on public.resources;
create policy "Players read the resources a shared recipe uses"
  on public.resources
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.recipe_ingredients i
       where i.resource_id = resources.id
    )
    or exists (
      select 1
        from public.recipes r
       where r.output_resource_id = resources.id
    )
  );

-- A player may see who else has been shown a recipe they can see; nobody
-- else's grants, and no grant on a recipe hidden from them.
drop policy if exists "Viewers are the DM's" on public.recipe_viewers;
create policy "Viewers are the DM's"
  on public.recipe_viewers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "A player reads the grants on a recipe they can see"
  on public.recipe_viewers;
create policy "A player reads the grants on a recipe they can see"
  on public.recipe_viewers
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.recipes r
       where r.id = recipe_viewers.recipe_id
    )
  );

-- ---------------------------------------------------------------------------
-- Changing who can see a recipe
-- ---------------------------------------------------------------------------

/*
 * The same shape as set_recipe_ingredients, and for the same reason:
 * replacing the viewers is a delete and an insert, and done from the
 * browser as two requests a refused insert would leave the recipe shared
 * with nobody while the screen looked like it had saved.
 *
 * Joining auth.users rather than inserting the array straight means an id
 * for an account that has since gone is dropped instead of raising a
 * foreign key error that tells the DM nothing.
 */
create or replace function public.set_recipe_viewers(
  p_recipe_id text,
  p_user_ids  uuid[]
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
    raise exception 'only the DM decides who sees a recipe';
  end if;

  if not exists (select 1 from public.recipes where id = p_recipe_id) then
    raise exception 'no recipe called %', p_recipe_id;
  end if;

  delete from public.recipe_viewers where recipe_id = p_recipe_id;

  insert into public.recipe_viewers (recipe_id, user_id, granted_by)
  select p_recipe_id, u.id, auth.uid()
    from auth.users u
   where u.id = any (coalesce(p_user_ids, '{}'::uuid[]));

  select count(*) into v_count
    from public.recipe_viewers where recipe_id = p_recipe_id;

  return v_count;
end;
$$;

revoke all on function public.set_recipe_viewers(text, uuid[]) from public;
grant execute on function public.set_recipe_viewers(text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Check afterwards
--
-- The REST API keeps its own picture of the columns and notices a new one
-- within a moment. If the Crafting page still reads zero recipes straight
-- after this runs, give it that moment, or hit Reload schema under
-- Settings -> API in the dashboard.
--
-- As the DM, everything is still there:
--
--   select count(*) from public.recipes;            -- 411
--   select count(*) from public.resources;          -- 180
--
-- Share one recipe with one player and nothing else follows it:
--
--   select public.set_recipe_viewers(
--     'REC001',
--     array(select id from auth.users where email = 'player@example.com')
--   );
--
-- Signed in as that player, these should return 1, that recipe's lines,
-- and only the materials those lines name:
--
--   select count(*) from public.recipes;
--   select * from public.recipe_ingredients;
--   select id, name from public.resources;
--
-- And with nothing shared at all, every one of them returns none.
-- ---------------------------------------------------------------------------
