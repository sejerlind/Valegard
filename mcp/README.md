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

Nothing to configure on the server. Send your own Valegard sign-in as a
request header on the connector:

```
Authorization: Basic <base64 of email:password>
```

Build the value with:

```bash
node -e "console.log('Basic ' + Buffer.from('you@example.com:your-password').toString('base64'))"
```

`create_job`, `update_job` and `set_job_visibility` then appear. Call `whoami`
to check — it names the account and says why posting is unavailable when it is.

The endpoint signs in as you and makes the write with your token, so row level
security applies **your** permissions: each DM posts as themselves, and
removing someone from `admins` revokes them here too, immediately. Nothing is
stored on the server — no shared secret, no service account, no environment
variables.

A connector config is static, so whatever it sends has to be long-lived.
Access tokens expire within the hour and refresh tokens rotate on use, which
leaves the sign-in itself. Because that is the account's master credential,
**make a separate account for the connector** rather than using your own — add
it to `admins` like any other, and a leaked header then costs you only that
account.

Deleting is not exposed here either.

Request-header auth on claude.ai is a beta limited to some organisations.
Claude Code can always send the header.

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
