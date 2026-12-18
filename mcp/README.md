# Valegard MCP servers

There are two, for different situations.

| | Remote (`/api/mcp`) | Local (this folder) |
| --- | --- | --- |
| Setup | A URL. Nothing to install | Clone, `npm install`, edit a config file |
| Needs Node | No | Yes |
| Can read the board | Yes | Yes |
| Can post and edit | Yes, with a token | Yes, signed in as an admin |
| Works in the claude.ai web app | Yes | No |

**Give the remote one to anybody who just needs to ask questions.** Use the
local one when you want to post.

## Remote: add by URL

Once the site is deployed, add this as a custom connector in your Claude
client:

```
https://<your-vercel-domain>/api/mcp
```

No sign-in, no install, works on a phone. Without a token it offers
`list_jobs`, `get_job`, `list_rings` and `whoami`, and sees exactly what the
public board shows — hidden drafts and completed postings are not reachable.

### Letting the remote one post

Set three environment variables in Vercel, then add the token to the connector
as an `Authorization` header:

| Variable | What it is |
| --- | --- |
| `VALEGARD_MCP_TOKEN` | A long random string you invent. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` |
| `VALEGARD_MCP_EMAIL` | A Supabase account that is in `admins`. A dedicated one is tidier than your own |
| `VALEGARD_MCP_PASSWORD` | That account's password |

Redeploy, then in the connector set a request header:

```
Authorization: Bearer <your token>
```

`create_job`, `update_job` and `set_job_visibility` then appear. Call `whoami`
to check: it says whether the session may post, and why not if it cannot.

The token only decides whether the posting tools are offered. The write itself
is made as that Supabase account, so row level security still decides what may
change — a leaked token can do no more than that account is an admin for, and
revoking it is one environment variable.

Deleting is not exposed here either.

Note that request-header auth on claude.ai is a beta limited to some
organisations. Claude Code can always send the header.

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
