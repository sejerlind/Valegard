# Valegard MCP servers

There are two, for different situations.

| | Remote (`/api/mcp`) | Local (this folder) |
| --- | --- | --- |
| Setup | A URL. Nothing to install | Clone, `npm install`, edit a config file |
| Needs Node | No | Yes |
| Can read the board | Yes | Yes |
| Can post and edit | No | Yes, signed in as an admin |
| Works in the claude.ai web app | Yes | No |

**Give the remote one to anybody who just needs to ask questions.** Use the
local one when you want to post.

## Remote: add by URL

Once the site is deployed, add this as a custom connector in your Claude
client:

```
https://<your-vercel-domain>/api/mcp
```

No sign-in, no install, works on a phone. It offers `list_jobs`, `get_job` and
`list_rings`, and sees exactly what the public board shows — hidden drafts and
completed postings are not reachable through it.

It is read-only on purpose: anyone with the URL can reach it, so it is given no
power the public website does not already give away.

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
