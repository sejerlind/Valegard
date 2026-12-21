-- What the policies in 2026-12-20_recipe_visibility.sql actually do, asked
-- of a real Postgres. Every check raises on a wrong answer, so psql with
-- ON_ERROR_STOP returns non-zero the moment one of them is wrong.

\set dm  '11111111-1111-1111-1111-111111111111'
\set one '22222222-2222-2222-2222-222222222222'
\set two '33333333-3333-3333-3333-333333333333'

-- ---------------------------------------------------------------------
-- 1. Nothing shared: a player sees none of it
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'one';

do $$
declare
  recipes     integer;
  ingredients integer;
  resources   integer;
  costs       integer;
begin
  select count(*) into recipes     from public.recipes;
  select count(*) into ingredients from public.recipe_ingredients;
  select count(*) into resources   from public.resources;
  select count(*) into costs       from public.recipe_costs;

  if recipes <> 0 or ingredients <> 0 or resources <> 0 or costs <> 0 then
    raise exception
      'a player with nothing shared saw % recipes, % lines, % resources, % cost rows',
      recipes, ingredients, resources, costs;
  end if;
  raise notice '1 ok  nothing shared, nothing seen';
end
$$;

-- ---------------------------------------------------------------------
-- 2. A player cannot share a recipe with themselves
-- ---------------------------------------------------------------------

do $$
declare
  refused boolean := false;
begin
  begin
    perform public.set_recipe_viewers('REC001', array['22222222-2222-2222-2222-222222222222'::uuid]);
  exception when others then
    refused := true;
  end;

  if not refused then
    raise exception 'a player was allowed to share a recipe';
  end if;
  raise notice '2 ok  a player cannot share a recipe';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 3. The DM shares one recipe with one player
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'dm';

do $$
declare
  named integer;
begin
  named := public.set_recipe_viewers(
    'REC001',
    array['22222222-2222-2222-2222-222222222222'::uuid]
  );
  if named <> 1 then
    raise exception 'set_recipe_viewers named % viewers, wanted 1', named;
  end if;
  raise notice '3 ok  the DM shared REC001 with one player';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 4. That player, and only that one, can read it — with its lines and
--    the two materials those lines name, and nothing else
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'one';

do $$
declare
  ids       text;
  lines     integer;
  materials text;
  value     numeric;
begin
  select string_agg(id, ',' order by id) into ids from public.recipes;
  if ids is distinct from 'REC001' then
    raise exception 'the named player saw recipes [%], wanted REC001', ids;
  end if;

  select count(*) into lines from public.recipe_ingredients;
  if lines <> 2 then
    raise exception 'the named player saw % ingredient lines, wanted 2', lines;
  end if;

  select string_agg(id, ',' order by id) into materials from public.resources;
  if materials is distinct from 'MAT001,MAT002' then
    raise exception 'the named player saw materials [%], wanted MAT001,MAT002', materials;
  end if;

  /* The view is security_invoker, so it had better add up for them too:
     4 x 2gp + 3 x 3gp = 17gp. A hidden material would understate it. */
  select ingredient_value into value from public.recipe_costs where recipe_id = 'REC001';
  if value <> 17 then
    raise exception 'REC001 cost the named player % gp, wanted 17', value;
  end if;

  raise notice '4 ok  the named player sees REC001, its 2 lines, its 2 materials, 17gp';
end
$$;

reset role;
set role authenticated;
set test.uid = :'two';

do $$
declare
  recipes   integer;
  resources integer;
begin
  select count(*) into recipes   from public.recipes;
  select count(*) into resources from public.resources;
  if recipes <> 0 or resources <> 0 then
    raise exception
      'the other player saw % recipes and % resources, wanted none', recipes, resources;
  end if;
  raise notice '4 ok  the other player still sees nothing';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 5. A shared recipe is still read-only to the player it was shared with
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'one';

do $$
declare
  touched integer;
begin
  update public.recipes set sale_value = 999 where id = 'REC001';
  get diagnostics touched = row_count;
  if touched <> 0 then
    raise exception 'a player changed % recipe rows', touched;
  end if;

  update public.recipes set shared_with_all = true where id = 'REC001';
  get diagnostics touched = row_count;
  if touched <> 0 then
    raise exception 'a player opened % recipes to the whole party', touched;
  end if;

  raise notice '5 ok  a shared recipe is read-only to the player';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 6. The whole-party switch
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'dm';
update public.recipes set shared_with_all = true where id = 'REC002';
reset role;
reset test.uid;

set role authenticated;
set test.uid = :'two';

do $$
declare
  ids       text;
  materials text;
begin
  select string_agg(id, ',' order by id) into ids from public.recipes;
  if ids is distinct from 'REC002' then
    raise exception 'the unnamed player saw [%], wanted REC002 alone', ids;
  end if;

  select string_agg(id, ',' order by id) into materials from public.resources;
  if materials is distinct from 'MAT003' then
    raise exception 'the unnamed player saw materials [%], wanted MAT003', materials;
  end if;

  raise notice '6 ok  the party-wide switch reaches a player nobody named';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 7. A refining recipe carries the material it produces
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'dm';
select public.set_recipe_viewers(
  'REC003',
  array['22222222-2222-2222-2222-222222222222'::uuid]
);
reset role;
reset test.uid;

set role authenticated;
set test.uid = :'one';

do $$
declare
  materials text;
begin
  select string_agg(id, ',' order by id) into materials from public.resources;
  /* MAT001 and MAT002 from REC001's lines, MAT003 as REC003's output. */
  if materials is distinct from 'MAT001,MAT002,MAT003' then
    raise exception 'after the refining recipe the player saw [%]', materials;
  end if;
  raise notice '7 ok  a refining recipe carries the material it produces';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 8. Taking it back
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'dm';
select public.set_recipe_viewers('REC001', '{}'::uuid[]);
select public.set_recipe_viewers('REC003', '{}'::uuid[]);
update public.recipes set shared_with_all = false where id = 'REC002';
reset role;
reset test.uid;

set role authenticated;
set test.uid = :'one';

do $$
declare
  recipes   integer;
  resources integer;
begin
  select count(*) into recipes   from public.recipes;
  select count(*) into resources from public.resources;
  if recipes <> 0 or resources <> 0 then
    raise exception
      'after unsharing, the player still saw % recipes and % resources',
      recipes, resources;
  end if;
  raise notice '8 ok  unsharing closes it again, materials included';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 9. None of this took anything from the DM
-- ---------------------------------------------------------------------

set role authenticated;
set test.uid = :'dm';

do $$
declare
  recipes   integer;
  resources integer;
  lines     integer;
begin
  select count(*) into recipes   from public.recipes;
  select count(*) into resources from public.resources;
  select count(*) into lines     from public.recipe_ingredients;
  if recipes <> 3 or resources <> 3 or lines <> 3 then
    raise exception
      'the DM saw % recipes, % resources, % lines; wanted 3, 3, 3',
      recipes, resources, lines;
  end if;
  raise notice '9 ok  the DM still has the whole database';
end
$$;

reset role;
reset test.uid;

-- ---------------------------------------------------------------------
-- 10. And the signed-out reader has none of it
-- ---------------------------------------------------------------------

set role anon;

do $$
declare
  recipes integer;
begin
  select count(*) into recipes from public.recipes;
  if recipes <> 0 then
    raise exception 'a signed-out reader saw % recipes', recipes;
  end if;
  raise notice '10 ok  signed out, nothing at all';
end
$$;

reset role;

\echo 'ALL CHECKS PASSED'
