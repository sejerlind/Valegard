# Valegard

Companion site for the **Valegard** D&D campaign — the last city of humanity, and
the Delvers who leave it. First feature: the **Job Board**.

## Stack

- Next.js 15 (App Router) + TypeScript
- Tailwind CSS v4
- Supabase (Postgres) for the job postings

## Running it

```bash
npm install
npm run dev
```

Then open http://localhost:3000 — the board lives at `/job-board`.

## Supabase

Project: `bacxcmliegiyjkrtuqxo` (eu-west-2).

`.env.local` already holds the connection values:

```
NEXT_PUBLIC_SUPABASE_URL=https://bacxcmliegiyjkrtuqxo.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
```

The publishable key is safe in the browser: the `jobs` table has row level
security on with a read-only public policy, so the site can read postings and
nobody can write them from the client.

### One-time setup

Open the [SQL editor](https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql),
paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and run it.
That creates the `jobs` table, the read policy, and the example postings.

The file is safe to re-run: it only adds what is missing, and seeding uses
`on conflict do nothing`, so postings you have edited are never overwritten.
Re-run it after pulling changes that add a column.

### Migrations

Changes that add columns to an existing table also ship as a standalone file
in [`supabase/migrations/`](supabase/migrations), so you can apply just that
change rather than re-reading the whole schema. They are safe to re-run and
never overwrite values you have set.

Until that runs, the board renders the same postings from
`src/data/fallback-jobs.ts` and shows a small notice saying so — so the site
never comes up empty.

### Adding a posting

Use the Supabase **Table editor** → `jobs` → Insert row. Fields:

| Column | Notes |
| --- | --- |
| `code` | Tag number shown large, e.g. `J-07`. Must be unique. |
| `title` | Posting name under the code. |
| `job_type` | Survey, Gathering, Recovery, Hunt, Escort, Extraction… |
| `client` | Who posted it. |
| `destination` | Where beyond the Barrier. |
| `threat` | `Unknown` · `Low` · `Moderate` · `High` · `Extreme` (sets the dot colour). |
| `reward` | Free text — shown in red ink. |
| `duration` | Free text, e.g. `4 days`. |
| `party_min` / `party_max` | Recommended party size. Renders as `3–5 Delvers`, or `4 Delvers` when equal. Leave both null to hide the row. |
| `ring` | How far beyond the Barrier: `1` nearest the city to `5` furthest out. Null hides the row. Ring **names** live in [`src/data/rings.ts`](src/data/rings.ts), not the database. |
| `summary` | Shown when a player expands **Read brief**. |
| `objectives` | Postgres `text[]`, one objective per entry. |
| `notice` | Small caps line across the bottom of the tag. |
| `status` | `open` · `claimed` · `expired` get a stamp. **`completed` is never rendered** — mark a finished job completed and it leaves the board while the row survives as a record. |
| `sort_order` | Lower numbers pin higher on the board. |
| `is_visible` | **The DM switch.** `false` keeps a drafted posting off the board. |

The board revalidates once a minute, so edits appear without a redeploy.

### Naming the rings

A posting stores only its ring number. The names are lore, so they live in
[`src/data/rings.ts`](src/data/rings.ts) — fill in the five `name` fields
there and every tag picks them up. While a name is blank the tag just reads
`Ring II`, so nothing breaks before you have named them.

### Drafting postings the party cannot see

Write as many postings as you like and leave `is_visible` unchecked. Flip it to
true when the party is ready for that job.

Hidden rows are filtered in the row level security policy itself, not just in
the site's query — so a drafted posting is never sent to the browser at all,
even though the publishable key is public. No spoilers in the network tab.

`J-07` ships hidden as a working example.

## Layout

```
src/app/page.tsx            Campaign intro
src/app/job-board/page.tsx  Job board (server-rendered, fetches Supabase)
src/app/religions/page.tsx  Religions of the Old World (static lore)
src/components/JobBoard.tsx Filters + search
src/components/JobTag.tsx   The pinned cargo-tag posting
src/lib/jobs.ts             Types + data loading with fallback
src/lib/supabase.ts         Supabase client
src/data/fallback-jobs.ts   Seed postings used when the table is unavailable
src/data/religions.ts       Religion lore — edit here, no database involved
supabase/schema.sql         Table, RLS policy, seed data
```

## Troubleshooting

### `EPERM: operation not permitted, open '...\.next\trace'`

Two causes, in order of likelihood:

**1. Two dev servers at once.** Both Next processes write the same `.next/trace`
and the second one crashes. The giveaway is the line just above the error:

```
⚠ Port 3000 is in use by process 28720, using available port 3001 instead.
```

Stop the other server before starting a new one:

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

**2. OneDrive locking build output.** The project lives in a synced folder, and
OneDrive occasionally holds `.next/trace` open mid-write — most often during
heavy sync, right after `npm install`. Clear the stale build directory and retry:

```powershell
cmd /c rd /s /q .next
```

Next.js writes that trace file unconditionally — there is no config flag to turn
it off, and relocating `.next` outside the project via a junction breaks Node's
module resolution. The durable fix is to keep the project outside OneDrive
(e.g. `C:\dev\Valegard`).
