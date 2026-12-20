# Valegard

Companion site for the **Valegard** D&D campaign — the last city of humanity,
and the Delvers who leave it.

**Live at [valegard.vercel.app](https://valegard.vercel.app)** — private: every
page needs an account, which the DM creates.

| Page | What it is |
| --- | --- |
| `/` | The campaign intro |
| `/job-board` | Expedition postings, as pinned cargo tags |
| `/world` | The setting, and an interactive map of the city |
| `/religions` | The seven Old World faiths |
| `/admin` | Where the DM manages postings (admins only) |
| `/delver` | Where a player lands: the jobs they have signed up for |
| `/login` | Everyone signs in here |

Built with Next.js 15 (App Router), TypeScript, Tailwind v4, and Supabase for
the postings.

---

## Running it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Node 20 or newer. Use
**http://127.0.0.1:3000** instead if you want to sign in with ChatGPT on
[The Archive](#the-archive-chat-on-your-own-chatgpt-plan) — that flow accepts
no other host.

One step more per clone, so the push guard is in place:

```bash
git config core.hooksPath .githooks
```

It refuses a push that would land on `main`, which deploys — see
[Contributing](#contributing).

Connection values live in `.env.local`, which is gitignored:

```
NEXT_PUBLIC_SUPABASE_URL=https://bacxcmliegiyjkrtuqxo.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
VALEGARD_OAUTH_SECRET=
```

The first two are public by design and ship to the browser. The third is
server only: the OAuth helper functions refuse any caller that cannot present
it, which is what keeps them closed to anyone else holding the publishable
key. Set it on Vercel too — see
[`2026-12-20_oauth_server_secret.sql`](supabase/migrations/2026-12-20_oauth_server_secret.sql)
for how to generate and arm one. Two optional ones for The Archive are in
[`.env.example`](.env.example); without them the chat registers its own
ChatGPT client and keeps credentials under your home directory.

If Supabase is unreachable or a column is missing, the board falls back to the
bundled postings in `src/data/fallback-jobs.ts` and says so on the page — it
never comes up empty.

---

## Running the board

Everything below is the DM's day-to-day. Go to
[`/admin`](https://valegard.vercel.app/admin) and sign in; the Supabase table
editor is no longer needed.

### Posting a job

**New posting** opens a form with every field. The important ones:

| Field | Notes |
| --- | --- |
| `code` | Shown large on the tag, e.g. `J-07`. Must be unique |
| `title` | The name under the code |
| `job_type` | Survey, Gathering, Recovery, Hunt, Escort, Extraction… |
| `client` | Who posted it |
| `destination` | Where beyond the Barrier |
| `ring` | How far out: `1` nearest the city to `5` furthest. Blank hides the row |
| `threat` | Unknown · Low · Moderate · High · Extreme — sets the dot colour |
| `party_min` / `party_max` | Renders as `3–5 Delvers`, or `4 Delvers` when equal. Both blank hides the row |
| `duration` | Free text, e.g. `4 days` |
| `reward` | Free text, shown in red ink |
| `summary` | Shown when a player expands **Read brief** |
| `objectives` | One per line |
| `notice` | The small-caps line across the bottom of the tag |
| `sort_order` | Lower numbers pin higher on the board |

The public board revalidates once a minute, so edits appear within the minute
without a redeploy.

### Drafting something the party cannot see

Leave **Visible on the public board** unticked. Write as many as you like and
reveal them when the party is ready.

Hidden postings are filtered by the database rule itself, not just by the
site's query, so a draft is never sent to the browser at all. No spoilers in
the network tab.

### Taking a job off the board

Set its status to **completed**. It disappears from the board but the row
survives as a record. Prefer this to deleting, which cannot be undone.

`open`, `claimed` and `expired` each show a stamp on the tag.

### Naming the rings

A posting stores only its ring *number*. The names are lore, so they live in
[`src/data/rings.json`](src/data/rings.json) — fill in the five `name` fields
and the site, both MCP servers and the admin dropdown all pick them up.

Until then a tag just reads `Ring II`, so nothing breaks while they are blank.

---

## Asking an assistant about the board

Add this as a custom connector in Claude — web, desktop or phone:

```
https://valegard.vercel.app/api/mcp
```

**To ask questions**, a player adds that URL and signs in with the account you
made them. They get the same postings the board shows them.

Pick **OAuth** with **automatic registration (DCR)**. Claude sends you to a
Valegard page to sign in, and the tools appear: reading for any account,
posting as well for an admin. Both are done as that person, so the same row
level security that guards the website guards this.

Detail in [`mcp/README.md`](mcp/README.md).

There is also a local server in [`mcp/`](mcp) that runs on your own machine,
useful offline or against a dev database.

## The Archive: chat on your own ChatGPT plan

`/chat` is a chat window grounded in the player handout and the map. Valegard
holds **no OpenAI API key and pays for nothing**: each person signs in with
their own ChatGPT account, and every answer is billed to that account's plan.
Someone who has not connected one simply has no chat.

This is OpenAI's **Sign in with ChatGPT** token sharing, documented at
[developers.openai.com/siwc/token-sharing-open-source][siwc]. The sign-in gives
the site an identity and permission to make Responses API calls on that plan.
It gives it no access to anyone's ChatGPT conversations and no API key.

[siwc]: https://developers.openai.com/siwc/token-sharing-open-source

### What it runs on, and what it does not

The flow is written for open-source and locally hosted apps, and that shows in
one hard requirement: without a client registered with OpenAI, the only
callback it accepts is an **HTTP loopback on `127.0.0.1`**. So the chat works
when you run the site on your own machine, and the sign-in cannot complete on
`valegard.vercel.app` as things stand. Two things are needed to change that:

1. A registered client id. Paid and remotely hosted apps go through the
   [interest form](https://openai.com/form/sign-in-with-chatgpt-interest/);
   approved ones register a callback at
   [platform.openai.com/oauth-apps](https://platform.openai.com/oauth-apps) and
   get an `oaiapp_...` id to put in `VALEGARD_CHATGPT_CLIENT_ID`.
2. A credential store that survives a lambda. The current one is a file, and
   `src/lib/chatgpt-store.ts` says what a database-backed one would look like —
   the same shape the `oauth_tokens` table already uses.

Until both exist, the page says so rather than offering a button that cannot
work.

### Using it locally

Open the site at **`http://127.0.0.1:3000`**, not `localhost:3000` — OpenAI
treats them as different hosts, and so does the browser's cookie jar. Then
sign in to Valegard as usual, open **The Archive**, and choose *Continue with
ChatGPT*. The first sign-in registers a client with OpenAI and keeps the id it
is given; later ones reuse it.

Tokens land in `~/.valegard/chatgpt.json`, owner-only, one record per Valegard
account. Override the path with `VALEGARD_CHATGPT_STORE`. Nothing in that file
reaches the browser: the page posts a conversation to `/api/chat` and reads
back a stream of text, and the access token stays in the server process.

*Disconnect ChatGPT* hands the refresh token back to OpenAI and then forgets
it. If OpenAI does not confirm the revocation the page says so, because the
grant may still be live — ChatGPT Settings → Connected apps is the backstop.

### It can use the board

The Archive has the same tools as the MCP connector, from the same place —
[`src/lib/board-tools.ts`](src/lib/board-tools.ts), which both the chat and
`/api/mcp` import, so the two cannot drift apart. It can list postings, read
one in full, and name the rings; an admin also gets `create_job`,
`update_job` and `set_job_visibility`.

Every tool call is made with **the asking person's own Supabase token**, not
the site's and not the model's. So a player sees what a player sees, the
writing tools are not offered to them, and row level security would refuse
the write even if they were. The ChatGPT credential pays for the thinking
and touches nothing in the database.

The page names each lookup as it happens, so a pause has a reason on it.

### What it will and will not answer

The model is told that `src/data/world.ts` is the whole of the setting and that
anything beyond it is the DM's call, for the reason that file's own comment
gives: a model asked about a fantasy city it does not know will invent
something plausible, and a player cannot tell the difference. Rules questions
are answered as rules questions. The page says, every time, that answers are
not canon.

Usage limits are the account's own. On ChatGPT Plus the five-hour limit is
shared across every app including ChatGPT itself, so a heavy session here eats
into the same allowance; Pro accounts are not capped that way.

## Supabase

Project `bacxcmliegiyjkrtuqxo` (eu-west-2).

### First-time setup

Run [`supabase/schema.sql`](supabase/schema.sql) in the
[SQL editor](https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql).
It creates the `jobs` table, its policies and some example postings.

Safe to re-run: it only adds what is missing, and seeding uses
`on conflict do nothing`, so postings you have edited are never overwritten.

### Migrations

Later changes ship individually in
[`supabase/migrations/`](supabase/migrations) so you can apply one rather than
re-reading the whole schema. All are re-runnable and never overwrite values you
have set. Run them in date order.

| File | What it does |
| --- | --- |
| `2026-10-17_party_size.sql` | Recommended party size on a posting |
| `2026-10-25_ring.sql` | How far beyond the Barrier a posting goes |
| `2026-12-17_admin_auth.sql` | The `admins` table, and who may write |
| `2026-12-18_oauth.sql` | OAuth, so the MCP connector can sign people in |
| `2026-12-18_private_board.sql` | Closes the board: reading needs an account |
| `2026-12-18_party_signups.sql` | A party signs up together |
| `2026-12-19_characters.sql` | A character per player, and party names |
| `2026-12-19_skill_tree.sql` | The skill tree, the gold ledger and profession levels |
| `2026-12-20_job_log.sql` | A service record per delver, and payouts that name a job |
| `2026-12-20_crafting_tables.sql` | Resources, recipes and ingredients, with derived costs as a view |
| `2026-12-20_crafting_seed.sql` | The workbook's rows. **Not in this repo** — see below |
| `2026-12-20_oauth_server_secret.sql` | Shuts the OAuth helper functions to everyone but this server |

`private_board` wants the matching code deployed first. Between running it and
that deploy, the board would fall back to the bundled example postings.

`crafting_seed` is the one that is not here. `resources` and `recipes` are the
DM's alone to read, and a copy of their rows in a public repository would hand
players the true name and value of everything their characters have not yet
identified — row level security cannot help with that. The tables are public,
the rows are not: the file lives in [`supabase/private/`](supabase/private),
which is gitignored, and
[`supabase/tools/dump-crafting-seed.sql`](supabase/tools/dump-crafting-seed.sql)
writes a fresh copy out of the database if that one is lost.

`oauth_server_secret` has its own four-step order written at the top of the
file, and it will not take the site down if you follow it: the gate stays
dormant until you arm it, so there is room to deploy in between. Skip the
arming step and the functions stay exactly as open as they are now.

### Characters

Each player sets a character on their `/delver` page: name, ancestry, class,
level, and optionally a link to their D&D Beyond sheet. Party lists then read
`Thorin · Mazira · Sel` rather than email fragments. Anyone without one shows
as "a delver", so nothing breaks before they fill it in.

**Nothing is read from D&D Beyond.** They have no supported API — their own
staff say the character JSON is internal and may change without warning — so
the link is a shortcut to the sheet and the fields are typed in. The service
does answer requests, so auto-filling those fields is possible later; it is
not built on, because a change at their end would quietly produce wrong
numbers rather than an obvious failure.

Characters use ordinary row level security rather than the functions the rest
of the schema leans on: the row is the unit of ownership, so "your own row"
states the rule exactly. Every member can read every character, which is what
lets a party name itself.

### Crafting: resources and recipes

`/admin/crafting` — reached from **Crafting** in the header, beside
**Workshop**, and from the jump links on the admin board — holds what used to
be `03 Resources`, `04 Recipes & Items` and `04b Recipe Ingredients` in the
campaign workbook: 180 resources, 411
recipes and the 1,050 ingredient lines between them. Search, filter by
profession or tier, edit in place, add and delete.

**Three of the workbook's columns are gone, on purpose.** Ingredient value,
highest material tier and craft requirement are arithmetic over the other
columns, and every one of the 411 recipes agreed with the formula exactly,
so they live in the `recipe_costs` view instead:

| Was a column | Is now computed as |
| --- | --- |
| Ingredient Value | `sum(quantity × resource base value)` |
| Highest Material Tier | `max(ingredient tier)` |
| Craft Requirement | `max(recipe tier, highest material tier)` |
| Base Profession XP | `recipe tier × 5`, a generated column on the row |

In a sheet those drift the moment a price is edited and nobody re-drags the
formula. Here editing one resource's base value reprices every recipe that
uses it, because there is nothing to forget. The recipe editor shows the
same sum live as you change the lines.

The workbook gave each recipe three ingredient columns, because a sheet has
to pick a number of columns. `recipe_ingredients` is one row per ingredient
with a `slot` to order them, so a recipe may have as many as it needs. The
same resource may not appear twice in one recipe — nine of the workbook's
runes did, reading "4 × Clear Quartz; 3 × Clear Quartz", and the seed merges
each into one line of seven. Value, tier and craft requirement are unchanged,
because all three are sums.
Rewriting those lines goes through `set_recipe_ingredients`, which replaces
them inside one transaction — done as a separate delete and insert from the
browser, a refused insert would leave a recipe with no ingredients at all
and the screen would look like it had saved.

Both migrations are re-runnable and the seed is `on conflict do nothing`, so
a row you have edited on the site is never overwritten by re-running it. To
reset one to the workbook's version, delete it and run the seed again.

**This is DM-only.** A player reading the resource table would learn the true
name and value of everything their character has never identified, which
`01 Rules` makes a thing to be earned. A knowledge-gated view for players is
its own piece of work, and so are the workbook's remaining tabs — locations,
drop tables, knowledge, the Barrier project, the workshop and the session log.

### Service records

Each delver's `/delver` page carries a record of the jobs they have been on:
date, posting, where it went, how it went for them, and what it paid.

A line is written automatically when you mark a posting **completed** on
`/admin` — one for every delver signed up to it at that moment. Backing out
beforehand leaves no trace, which is the point: the record is where they
actually went. You can then set each person's outcome (returned, failed,
died, withdrew) and add a note, or add a line by hand for a job that never
reached the board.

`job_signups` could not be the record. A row there is deleted the moment a
player leaves a posting, and deleting a posting takes its signups with it, so
`job_log` copies the code, title, destination, ring and threat onto the line
and keeps standing when the posting is gone.

Payouts can name a job: the **Pay out** box has a posting picker, and the
matching line of the record then shows what it paid. Gold stays a ledger —
the link is one nullable column on `delver_ledger`, so a payout for anything
else is unaffected.

### The skill tree

Each player's `/delver` page carries a tree of training they buy with the gold
they earn in a session. Three rules shape it:

- **The DM pays, the player spends.** Gold only enters a purse from the
  Workshop page. Everything is a ledger row, so a balance is always
  explainable and a correction is just another row.
- **A purchase is a request.** The player asks for a node; the DM approves or
  refuses it on `/admin`. Only an approval writes the negative row that spends
  the gold, and the cost is frozen when the request goes in, so repricing a
  node later cannot change what was agreed. Gold under a pending request shows
  as held and cannot be promised twice.
- **Profession levels are set by hand.** Smithing, Leatherworking,
  Woodworking, Alchemy, Enchanting and Jewelcrafting each carry a level 1–10
  that the DM keeps on the Workshop page. They are not bought and carry no XP
  here; they gate the nodes behind them.

The tree itself lives in the database and is edited from `/admin` → **The
tree**: add a node, reprice it, point it at a prerequisite, gate it behind a
profession level, or hide it while it is a draft. The seed follows
`02 Level Systems` in the campaign workbook — class training 2 to 20 at the
book's prices, plus three placeholder perks per profession to rename.

Every player write goes through a database function, never a table policy, for
the same reason signups do: a policy permissive enough to let someone ask for
a node would also let them award themselves the gold to pay for it.

### Signing up for a job

A posting is taken by a party, not one player. Each of them presses **Sign
up** and the tag counts them against the recommended size — `3 of 3–5 signed
up` — refusing anyone past `party_max`. The posting turns to claimed while
anyone is on it and back to open when the last person leaves, and it shows on
every member's `/delver` page.

`/admin` lists who is on each posting. Players see the count, not the
addresses.

Signing up goes through database functions rather than an update policy. Row
level security works on rows, not columns, so a policy permissive enough to
let a player sign up would also let them rewrite the reward. The functions
touch the signup table and the status, nothing else, and nobody can sign
anyone else up.

### Adding a player

Authentication → Users → **Add user**, tick **Auto Confirm User**, and give
them the password. That is the whole process: any account can read the board,
and only accounts in `admins` can change it.

Leave public signups **off**. With them on, anyone could make themselves an
account and read the board, which is what the sign-in requirement is for.

Remove someone by deleting their user in the dashboard.

### Letting someone post

1. **Create the user.** Authentication → Users → *Add user*. Tick **Auto
   Confirm User**, or sign-in fails with `Email not confirmed`.
2. **Run** [`2026-12-17_admin_auth.sql`](supabase/migrations/2026-12-17_admin_auth.sql)
   once, for the table and policies.
3. **Grant admin.** The commented lines at the bottom of that file do it —
   uncomment, change the address, run.

Each person needs their own grant; an account alone grants nothing. Revoke by
deleting their row from `public.admins`.

For the MCP connector to accept sign-ins, also run
[`2026-12-18_oauth.sql`](supabase/migrations/2026-12-18_oauth.sql).

Turn **off** public signups while you are there (Authentication → Sign In /
Providers). It is not what protects the board, but there is no reason to let
strangers register.

### How the protection actually works

Two separate rules, both enforced by Postgres rather than by the app:

- **Reading** needs any signed-in account. The publishable key alone returns
  nothing, so the board is not readable from the internet even though the key
  is public.
- **Writing** needs a row in `admins`. An account without one is refused:
  `new row violates row-level security policy for table "jobs"`.

The page gate and the `/admin` route guard are conveniences on top. Someone
who got past them would still see an empty board.

---

## Deployment

Vercel, connected to this repository; merging to `main` deploys production.
Nothing is pushed to `main` directly — see [Contributing](#contributing).

Both environment variables must be set in Vercel (Settings → Environment
Variables), and **the build succeeds without them**, which makes it easy to
miss — the board quietly serves fallback postings and `/admin` fails only when
visited. After adding them, redeploy.

Every pull request also gets its own preview deployment, separate from
production. A push that changed nothing but documentation skips the build —
[`scripts/vercel-ignore-build.sh`](scripts/vercel-ignore-build.sh) is wired up
as `ignoreCommand` in [`vercel.json`](vercel.json), and matches the
`paths-ignore` in CI.

**That script's exit codes are inverted**: `0` skips the build, `1` builds. So
every failure path in it exits 1. Reversing the two raises no error — it
quietly stops the site deploying, and the only sign is deployments reading
"skipped".

---

## Contributing

`main` is production, so changes reach it through a pull request rather than
straight onto it.

```bash
git switch -c my-change
# ...work...
git push -u origin my-change
gh pr create --fill
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) then runs four checks on
the pull request, in parallel:

| Check | What it runs |
| --- | --- |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) |
| Build | `npm run build`, with placeholder Supabase values |
| MCP server | `npm ci` in `mcp/`, then a parse of both modules |

Merge once all four are green. Vercel builds a preview for the branch
alongside them, so the change can be looked at before it ships.

A pull request that touches only markdown or the font licences skips CI
altogether — there is nothing in it for these checks to measure, and the run
is not worth the Actions minutes. Each job is also capped at 10 minutes (15
for the build), so a hung step fails rather than running to GitHub's six-hour
default.

The Build check passes placeholders rather than the real connection values
because every Supabase page is `force-dynamic` and falls back to the bundled
postings — the build never reaches the database, so a pull request build needs
no secret of ours.

### The push guard

Run this once per clone:

```bash
git config core.hooksPath .githooks
```

[`.githooks/pre-push`](.githooks/pre-push) then refuses a push that would land
on `main`, naming the branch flow instead. `--no-verify` walks past it, which
is the escape hatch for a genuine emergency.

**It is a guard rail, not a rule GitHub enforces.** Required checks and
protected branches need either GitHub Pro or a public repository, and this one
is private on the Free plan — so the CI result is advisory and the hook lives
only in clones that have been pointed at `.githooks`. On Pro, a single ruleset
on `main` — pull request required, those four checks required, no direct
pushes — would replace both and actually hold.

---

## Layout

```
src/app/
  page.tsx              Campaign intro
  job-board/            The board (server-rendered, revalidates each minute)
  world/                Setting, districts, interactive map
  religions/            The seven faiths
  admin/                Sign-in, the posting editor and /admin/crafting
  chat/                 The Archive, on the reader's own ChatGPT plan
  api/chat/             One chat turn, streamed back as SSE
  api/chatgpt/          Sign in with ChatGPT: start, callback, session, models
  api/mcp/              Remote MCP endpoint
  oauth/                OAuth server: register, authorize, token
  .well-known/          OAuth discovery documents
src/components/
  ChatPanel.tsx         The Archive's conversation and composer
  Markdown.tsx          Renders an answer without ever emitting HTML
  ChatSession.tsx       Who is answering, and the way out
  ChatGptConnect.tsx    The Sign in with ChatGPT button
  JobTag.tsx            A single pinned cargo tag
  JobBoard.tsx          Filters and search
  CityMap.tsx           Map hotspots, tooltips, expand view
  SkillTree.tsx         The training tree on /delver
  ServiceRecord.tsx     The job history on /delver
  admin/                Admin forms, lists and the crafting tables
src/lib/
  jobs.ts               Job types and formatters, safe on the client
  jobs-server.ts        Loading the board, server only
  crafting.ts           Resource and recipe types, safe on the client
  crafting-server.ts    Loading the crafting tables, server only
  job-log.ts            Record types and outcomes, safe on the client
  job-log-server.ts     Loading a record and the DM's view, server only
  skills.ts             Tree types and node states, safe on the client
  skills-server.ts      Loading a tree and the DM's view, server only
  chatgpt.ts            Sign in with ChatGPT: the protocol
  chatgpt-store.ts      Where a person's ChatGPT credential lives
  chatgpt-responses.ts  Inference on their plan, and OpenAI's error codes
  chatgpt-instructions.ts  What the model is told before anyone asks
  board-tools.ts        The board's tools, shared by /chat and /api/mcp
  oauth.ts              OAuth server helpers
  mcp-admin.ts          Who may read and post over MCP
  supabase/             Session-aware clients, server and browser
src/data/               Lore and seed data, edited by hand
src/fonts/              Self-hosted Cinzel and EB Garamond
src/middleware.ts       Refreshes the session, guards /admin
supabase/               Schema and migrations
mcp/                    Local MCP server, can post when signed in
scripts/                The Vercel ignored-build check
```

Content in `src/data/` is edited directly rather than stored in the database:
religions, the world text and map labels, and ring names. Only job postings
live in Supabase, because they change between sessions.

---

## Notes

**Fonts are self-hosted** in `src/fonts/`, not loaded through
`next/font/google`. That loader fetches from Google during the build, and the
fetch failing is what broke the first Vercel deploy. Local files make the build
reproducible, and visitors' browsers never call Google. Details in
[`src/fonts/README.md`](src/fonts/README.md).

**The map image is versioned by filename** (`valegard-map-v2.webp`). Next's
image optimiser caches by URL, so replacing the artwork in place serves the old
map. Bump the name when the map changes.

---

## Troubleshooting

### `EPERM: operation not permitted, open '...\.next\trace'`

**Two dev servers at once** is the usual cause — both write the same
`.next/trace`, and the second crashes. The giveaway is the line just above:

```
⚠ Port 3000 is in use by process 28720, using available port 3001 instead.
```

Stop the other one:

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

**OneDrive locking build output** is the other. The project sits in a synced
folder and OneDrive occasionally holds `.next/trace` open mid-write, most often
during heavy sync right after `npm install`. Clear it and retry:

```powershell
cmd /c rd /s /q .next
```

Next writes that file unconditionally — there is no flag to disable it, and
moving `.next` outside the project with a junction breaks Node's module
resolution. The durable fix is keeping the project outside OneDrive.

### The board shows "bundled example postings"

Supabase was unreachable or a column is missing — the notice names the reason.
Usually a migration has not been run yet, or the Vercel environment variables
are not set.
