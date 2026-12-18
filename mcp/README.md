# Valegard MCP servers

There are two, for different situations.

| | Remote (`/api/mcp`) | Local (this folder) |
| --- | --- | --- |
| Setup | A URL, then sign in | Clone, `npm install`, edit a config file |
| Needs Node | No | Yes |
| Can read the board | Yes | Yes |
| Can post and edit | Yes, after signing in | Yes, signed in as an admin |
| Works in the claude.ai web app | Yes | No |

**The remote one is the one to use.** Hand the bare URL to anyone who just
wants to ask about postings; sign in and it posts too. The local server is
there for working offline or against a dev database.

## Remote: add by URL

Add this as a custom connector in your Claude client:

```
https://valegard.vercel.app/api/mcp
```

Nothing to install, works in the web app and on a phone. Without signing in it
offers `list_jobs`, `get_job`, `list_rings` and `whoami`, and sees exactly what
the public board shows — hidden drafts and completed postings are not
reachable. That is all a player needs.

### Signing in, so you can post

Choose these when adding the connector:

| Setting | Value |
| --- | --- |
| Login method | **OAuth** |
| OAuth client | **Automatic registration (DCR)** |
| Other options | Turn on **Log in on demand** |

Then the first time a posting tool is used, Claude sends you to a Valegard
page, you sign in with your usual admin account, and click **Sign in and
allow**. `create_job`, `update_job` and `set_job_visibility` appear.

Call `whoami` at any point: it says whether the session may post, and why not
when it cannot.

#### "This server did not ask for login"

Expected. Claude probes the endpoint, gets a normal response without
credentials, and concludes no account is needed — which is true for reading.
**Log in on demand** is the setting that covers it: Claude then runs the sign-in
when a tool actually needs an account. Add the connector anyway.

The alternative would be refusing every unauthenticated request, which would
also take anonymous reading away from players. The warning is the better trade.

#### What a grant can do

The write is made with a token minted for **you**, so row level security
applies your permissions, exactly as on the website. Each DM posts as
themselves, and removing someone from `admins` revokes them here at once.

Revoke a connector by changing your password, which invalidates the stored
refresh token.

Deleting a posting is not exposed here. Do that on the site, where it asks you
to confirm.

### Fallback: a header instead of OAuth

Where OAuth is unavailable, the endpoint also accepts your sign-in directly:

```
Authorization: Basic <base64 of email:password>
```

```bash
node -e "console.log('Basic ' + Buffer.from('you@example.com:your-password').toString('base64'))"
```

Prefer OAuth. This puts your password in a client config, and because it is the
account's master credential, use a separate account added to `admins` rather
than your own.

### How it is built

`/api/mcp` is an OAuth 2.1 resource server, and the site is the authorization
server beside it: discovery at `/.well-known/oauth-protected-resource` and
`/.well-known/oauth-authorization-server`, registration at `/oauth/register`,
consent at `/oauth/authorize`, tokens at `/oauth/token`. PKCE with S256 is
required.

It fronts Supabase rather than replacing it. A grant keeps the person's
Supabase refresh token so a short-lived token can be minted for them later,
which is what keeps row level security in charge.

Three tables hold clients, codes and tokens. All have RLS on and **no
policies**, so nothing reaches them with the publishable key; the only way in
is a set of security definer functions that each do one narrow job. A code is
tied to `auth.uid()`, so one cannot be minted for another account. Our own
tokens are stored only as SHA-256 hashes. No service role key is used
anywhere.

Set up by running [`supabase/migrations/2026-12-18_oauth.sql`](../supabase/migrations/2026-12-18_oauth.sql).

## Local: a server that can post

Runs on your own machine. Reading works for anyone; **posting and editing
appear only** when the configured account signs in and is in the `admins`
table.

```bash
cd mcp
npm install
```

Two dependencies, no build step.

## Configure

### Read only — for players

Add this to your MCP client's config. Claude Desktop keeps it in
`claude_desktop_config.json`; Claude Code reads `.mcp.json`.

```json
{
  "mcpServers": {
    "valegard": {
      "command": "node",
      "args": ["C:/path/to/Valegard/mcp/server.mjs"],
      "env": {
        "VALEGARD_SUPABASE_URL": "https://bacxcmliegiyjkrtuqxo.supabase.co",
        "VALEGARD_SUPABASE_ANON_KEY": "sb_publishable_..."
      }
    }
  }
}
```

Those two values are the same ones the website uses and are safe to share —
they grant reading visible postings and nothing else.

### With posting rights — for the DM

Add your sign-in to the same `env` block:

```json
"VALEGARD_EMAIL": "you@example.com",
"VALEGARD_PASSWORD": "your-password"
```

Use the account you created in Supabase Auth and granted admin. The config
file lives on your own machine, outside this repository — **do not commit your
password**.

If the credentials are missing or wrong, the server says so and carries on
read-only rather than failing to start.

## Tools

Always available:

| Tool | What it does |
| --- | --- |
| `whoami` | Whether you are signed in, whether you may edit, and which tools you have |
| `list_jobs` | Filter by status, ring, threat, or a search term |
| `get_job` | One posting in full, brief and objectives included |
| `list_rings` | The five distance bands and their names |

Only when signed in as an admin:

| Tool | What it does |
| --- | --- |
| `create_job` | Add a posting. `is_visible: false` drafts it unseen |
| `update_job` | Change any fields on a posting |
| `set_job_visibility` | Put a posting on the board or take it off |

**Deleting is deliberately not exposed.** It is irreversible and an assistant
could do it from a vague instruction. Delete on the site, where it asks you to
confirm — or set the status to `completed`, which takes a posting off the board
while keeping the record.

## How the permission actually works

Hiding the posting tools is a courtesy, not the protection. Every write is
checked by row level security in Postgres against the `admins` table, so an
account that is not an admin is refused whatever it asks for. Verified: posting
with the publishable key alone returns

```
401  new row violates row-level security policy for table "jobs"
```

and hidden postings come back empty for an anonymous reader.

## Notes

Supabase is reached over plain REST rather than `@supabase/supabase-js`. That
library builds a realtime websocket client on startup, and recent versions need
a native `WebSocket`, which Node only has from version 22 — on Node 20 it
crashes before the server starts. Nothing here needs realtime.

Ring names are read from `../src/data/rings.json`, the same file the website
uses, so the two never disagree.
