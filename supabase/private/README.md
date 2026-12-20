# Campaign data that stays off GitHub

Everything in this folder is gitignored except this file. Nothing here is
needed to run the site, build it, or understand the schema — those all live in
`supabase/migrations/`, which is public and should stay that way.

## Why

`2026-12-20_crafting_tables.sql` gives `resources`, `recipes` and
`recipe_ingredients` a single policy each: the DM alone may read them. The
reason is written next to it — a player reading the resource table would learn
the true name and value of things their character has never identified, and
01 Rules makes that a thing to be earned.

The row level security does enforce that. It just cannot do anything about a
copy of the same rows sitting in a public repository, which is where the seed
file used to be: 180 resources, 411 recipes and 1,041 ingredient lines, names,
values, sources and all. Anyone who could read the repo could read the lot
without signing in to anything.

So the schema is public and the data is not.

## What belongs here

- `2026-12-20_crafting_seed.sql` — the workbook's rows, as they were first
  loaded. Kept as a local copy; the database is the source of truth now, since
  resources and recipes are edited on `/admin/crafting`.

Anything else whose contents players should not read. Campaign notes, drafted
postings, the text of a hidden skill node. Schema changes still go in
`supabase/migrations/` — it is the rows that stay here, not the tables.

## If you lose the copy in this folder

Run [`../tools/dump-crafting-seed.sql`](../tools/dump-crafting-seed.sql) in the
Supabase SQL editor. It reads the three tables and hands back the same insert
statements, `on conflict do nothing` and all, so the result can be saved
straight back here. It writes nothing.

If the SQL editor truncates a cell instead of copying it whole, export the
three tables as CSV from Table Editor → ⋯ → Export; the row counts the last
query prints are what a good export should match.

## What this does not undo

The seed was committed in `dc0ab05` and `3e07b36`, and the repository was
public for a while with those commits in it. Taking the file out of the working
tree does not take it out of history: anyone can still read it at those two
commits. Clearing that needs the history rewritten and force-pushed, which
rewrites every commit after it and breaks any clone that already exists.
