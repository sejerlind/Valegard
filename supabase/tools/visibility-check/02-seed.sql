-- A DM, two players, three materials and three recipes.

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'dm@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'one@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'two@example.com')
on conflict do nothing;

insert into public.admins (user_id, note)
  values ('11111111-1111-1111-1111-111111111111', 'The DM')
on conflict do nothing;

insert into public.skill_branches (key, title) values ('smithing', 'Smithing')
on conflict do nothing;

insert into public.resources (id, name, tier, family, rarity, base_value) values
  ('MAT001', 'Copper Ore', 1, 'Metal', 'Common', 2),
  ('MAT002', 'Tin Ore',    1, 'Metal', 'Common', 3),
  ('MAT003', 'Bronze Bar', 2, 'Metal', 'Common', 11)
on conflict do nothing;

insert into public.recipes (id, name, profession, tier, category) values
  ('REC001', 'Bronze Dagger', 'smithing', 1, 'Weapon'),
  ('REC002', 'Bronze Shield', 'smithing', 2, 'Armour')
on conflict do nothing;

-- A refining recipe: its output is a resource, with no ingredients of its
-- own, which is the other way a material can become readable.
insert into public.recipes (id, name, profession, tier, category, output_resource_id)
  values ('REC003', 'Smelt Bronze', 'smithing', 1, 'Refining', 'MAT003')
on conflict do nothing;

insert into public.recipe_ingredients (recipe_id, slot, resource_id, quantity) values
  ('REC001', 1, 'MAT001', 4),
  ('REC001', 2, 'MAT002', 3),
  ('REC002', 1, 'MAT003', 6)
on conflict do nothing;

-- Supabase grants these to the API roles by default; a bare Postgres does
-- not, and without them row level security never gets a say.
grant select, insert, update, delete on all tables in schema public
  to anon, authenticated;
