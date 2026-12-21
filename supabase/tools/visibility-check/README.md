# Checking who can see a recipe

The rule in `supabase/migrations/2026-12-20_recipe_visibility.sql` is
written as row level security, which means it is enforced for everyone and
readable by nobody: you cannot look at the Crafting page and tell whether a
player would see a row. These three files ask Postgres instead.

**Do not run them against the campaign database.** They invent accounts,
materials and recipes. They are meant for a throwaway Postgres:

```sh
docker run -d --rm --name valegard-rls -e POSTGRES_PASSWORD=throwaway postgres:16-alpine

run() { docker exec -i valegard-rls psql -U postgres -v ON_ERROR_STOP=1 -q -f - < "$1"; }

run supabase/tools/visibility-check/01-stub-supabase.sql
run supabase/migrations/2026-12-20_crafting_tables.sql
run supabase/migrations/2026-12-20_recipe_visibility.sql
run supabase/tools/visibility-check/02-seed.sql
run supabase/tools/visibility-check/03-checks.sql

docker stop valegard-rls
```

The last one prints `ALL CHECKS PASSED` and exits 0, or raises on the first
answer that is wrong. It checks that

1. a player with nothing shared sees no recipes, no ingredient lines, no
   materials and no cost rows;
2. a player cannot share a recipe, with themselves or anyone;
3. `set_recipe_viewers` names the viewers the DM passed it;
4. the named player sees that recipe, its lines and the materials those
   lines name — and that `recipe_costs` still adds up for them, which is
   what would break first if a material were hidden;
5. a shared recipe is still read-only to the player it was shared with,
   the `shared_with_all` switch included;
6. the whole-party switch reaches a player nobody named;
7. a refining recipe carries the material it produces;
8. unsharing closes it again, the materials with it;
9. none of it ever took anything away from the DM;
10. a signed-out reader has none of it.

`01-stub-supabase.sql` is the thin part: the `anon` and `authenticated`
roles, `auth.users`, an `auth.uid()` that reads a session setting so the
checks can speak as one account and then another, and the real `is_admin()`
over the real `admins` table. Everything else is the campaign's own SQL,
run unchanged.
