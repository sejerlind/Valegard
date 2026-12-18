#!/usr/bin/env node
/*
 * MCP server for the Valegard job board.
 *
 * Anyone running it can read the board. Posting and editing appear only
 * when the configured account signs in AND is in the admins table.
 *
 * That gate is a courtesy, not the security boundary: row level security
 * in Postgres refuses writes from a non-admin regardless of what this
 * process offers. Deleting a posting is deliberately not exposed — do that
 * on the site, where it asks you to confirm.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SupabaseRest, safeTerm } from "./supabase.mjs";
import { z } from "zod";

const HERE = dirname(fileURLToPath(import.meta.url));

/* Anything written to stdout corrupts the JSON-RPC stream. */
const log = (...args) => console.error("[valegard-mcp]", ...args);

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const SUPABASE_URL =
  process.env.VALEGARD_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY =
  process.env.VALEGARD_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  log(
    "Missing VALEGARD_SUPABASE_URL or VALEGARD_SUPABASE_ANON_KEY. " +
      "See mcp/README.md.",
  );
  process.exit(1);
}

const EMAIL = process.env.VALEGARD_EMAIL;
const PASSWORD = process.env.VALEGARD_PASSWORD;

const supabase = new SupabaseRest(SUPABASE_URL, SUPABASE_KEY);

// ---------------------------------------------------------------------------
// Ring names, shared with the site
// ---------------------------------------------------------------------------

const NUMERALS = ["I", "II", "III", "IV", "V"];

let RINGS = [];
try {
  RINGS = JSON.parse(
    readFileSync(join(HERE, "..", "src", "data", "rings.json"), "utf8"),
  );
} catch {
  log("Could not read src/data/rings.json; rings will show as numbers only.");
}

function ringLabel(ring) {
  if (ring === null || ring === undefined) return null;
  const label = `Ring ${NUMERALS[ring - 1] ?? ring}`;
  const name = RINGS.find((r) => r.ring === ring)?.name?.trim();
  return name ? `${label} — ${name}` : label;
}

function partyLabel(job) {
  const { party_min: min, party_max: max } = job;
  const word = (n) => (n === 1 ? "Delver" : "Delvers");
  if (min != null && max != null)
    return min === max ? `${min} ${word(min)}` : `${min}–${max} ${word(max)}`;
  if (min != null) return `${min}+ ${word(min)}`;
  if (max != null) return `Up to ${max} ${word(max)}`;
  return null;
}

// ---------------------------------------------------------------------------
// Sign in, and find out whether this account may write
// ---------------------------------------------------------------------------

let session = { signedIn: false, email: null, admin: false, problem: null };

async function signIn() {
  if (!EMAIL || !PASSWORD) {
    session.problem =
      "No VALEGARD_EMAIL / VALEGARD_PASSWORD configured, so this is a read-only session.";
    return;
  }

  let user;
  try {
    user = await supabase.signIn(EMAIL, PASSWORD);
  } catch (error) {
    session.problem = `Sign-in failed: ${error.message}`;
    log(session.problem);
    return;
  }

  session.signedIn = true;
  session.email = user?.email ?? EMAIL;

  try {
    session.admin = (await supabase.rpc("is_admin")) === true;
  } catch (error) {
    session.problem = `Signed in, but the admin check failed: ${error.message}`;
    log(session.problem);
    return;
  }
  if (!session.admin) {
    session.problem =
      "Signed in, but this account is not in the admins table, so it cannot change postings.";
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const SELECT =
  "id, code, title, job_type, client, destination, threat, reward, duration, " +
  "summary, objectives, notice, status, sort_order, is_visible, party_min, party_max, ring, " +
  "job_signups(user_id)";

function formatJob(job, { full = false } = {}) {
  const head = `${job.code} — ${job.title}`;
  const flags = [
    job.status !== "open" ? job.status : null,
    job.is_visible === false ? "hidden" : null,
  ].filter(Boolean);

  const lines = [
    flags.length ? `${head}  [${flags.join(", ")}]` : head,
    `  Type: ${job.job_type}`,
    `  Client: ${job.client}`,
    `  Destination: ${job.destination}`,
  ];

  const ring = ringLabel(job.ring);
  if (ring) lines.push(`  ${ring}`);
  lines.push(`  Threat: ${job.threat}`);

  const party = partyLabel(job);
  if (party) lines.push(`  Party: ${party}`);

  lines.push(`  Duration: ${job.duration}`);
  lines.push(`  Reward: ${job.reward}`);
  const signedUp = job.job_signups?.length ?? 0;
  if (signedUp > 0) lines.push(`  Signed up: ${signedUp}`);

  if (full) {
    if (job.summary) lines.push("", `  ${job.summary}`);
    if (job.objectives?.length) {
      lines.push("", "  Objectives:");
      for (const objective of job.objectives) lines.push(`    - ${objective}`);
    }
    if (job.notice) lines.push("", `  ${job.notice}`);
    lines.push("", `  sort_order: ${job.sort_order}`);
  }

  return lines.join("\n");
}

const text = (body) => ({ content: [{ type: "text", text: body }] });
const fail = (body) => ({ content: [{ type: "text", text: body }], isError: true });

/** Postgres errors are terse; name the ones a caller can act on. */
function explain(message) {
  if (message.includes("jobs_code_key"))
    return "That code is already taken — every posting needs a unique code.";
  if (message.includes("jobs_party_size_check"))
    return "Party size must be 1–12, and the minimum cannot exceed the maximum.";
  if (message.includes("jobs_ring_check")) return "Ring must be 1–5.";
  if (message.includes("row-level security"))
    return "The database refused the write: this account is not an admin.";
  return message;
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

/*
 * An update that changes nothing returns an empty array whether the code is
 * wrong or the row exists but the database refused the write. Look it up so
 * the caller is told which it was.
 */
async function explainNoRows(code) {
  try {
    const rows = await supabase.select("jobs", {
      columns: "code",
      filters: [`code=ilike.${encodeURIComponent(safeTerm(code))}`],
      limit: 1,
    });
    return rows.length
      ? `${rows[0].code} exists, but the database refused the change: this account is not an admin.`
      : `No posting with code ${code}.`;
  } catch {
    return `No posting with code ${code}.`;
  }
}

const server = new McpServer({ name: "valegard", version: "1.0.0" });

server.registerTool(
  "whoami",
  {
    title: "Who am I",
    description:
      "Report whether this session is signed in, whether it may edit the job board, and which tools are therefore available.",
    inputSchema: {},
  },
  async () => {
    const lines = [
      session.signedIn
        ? `Signed in as ${session.email}.`
        : "Not signed in. The board is private, so nothing will come back until you configure VALEGARD_EMAIL and VALEGARD_PASSWORD.",
      session.admin
        ? "This account is an admin: it can post and edit."
        : "This account cannot change postings.",
    ];
    if (session.problem) lines.push("", session.problem);
    lines.push(
      "",
      session.admin
        ? "Available: list_jobs, get_job, list_rings, create_job, update_job, set_job_visibility."
        : "Available: list_jobs, get_job, list_rings.",
    );
    return text(lines.join("\n"));
  },
);

server.registerTool(
  "list_jobs",
  {
    title: "List postings",
    description:
      "List job board postings, newest board order first. Without filters this is what the players see. Completed postings are excluded unless asked for.",
    inputSchema: {
      status: z
        .enum(["open", "claimed", "completed", "expired"])
        .optional()
        .describe("Only postings with this status."),
      ring: z.number().int().min(1).max(5).optional().describe("Only this ring."),
      threat: z
        .enum(["Unknown", "Low", "Moderate", "High", "Extreme"])
        .optional(),
      search: z
        .string()
        .optional()
        .describe("Match against title, client or destination."),
      include_hidden: z
        .boolean()
        .optional()
        .describe("Admins only: include postings not yet on the public board."),
      limit: z.number().int().min(1).max(100).optional(),
    },
  },
  async ({ status, ring, threat, search, include_hidden, limit }) => {
    const filters = [
      status ? `status=eq.${status}` : "status=neq.completed",
    ];
    if (ring !== undefined) filters.push(`ring=eq.${ring}`);
    if (threat) filters.push(`threat=eq.${threat}`);
    if (!include_hidden) filters.push("is_visible=eq.true");

    if (search) {
      const term = safeTerm(search);
      if (term) {
        const like = encodeURIComponent(`*${term}*`);
        filters.push(
          `or=(title.ilike.${like},client.ilike.${like},destination.ilike.${like})`,
        );
      }
    }

    let data;
    try {
      data = await supabase.select("jobs", {
        columns: SELECT,
        filters,
        order: ["sort_order.asc", "code.asc"],
        limit: limit ?? 50,
      });
    } catch (error) {
      return fail(explain(error.message));
    }
    if (!data.length)
      return text(
        session.signedIn
          ? "No postings match."
          : "No postings came back. The board is private, so set VALEGARD_EMAIL and VALEGARD_PASSWORD to read it.",
      );

    const note =
      include_hidden && !session.admin
        ? "\n\n(Hidden postings were requested, but this session is not an admin, so only public ones are shown.)"
        : "";

    return text(data.map((job) => formatJob(job)).join("\n\n") + note);
  },
);

server.registerTool(
  "get_job",
  {
    title: "Read a posting",
    description:
      "The full detail of one posting by its code, including the brief and objectives.",
    inputSchema: { code: z.string().describe("The posting code, e.g. J-04.") },
  },
  async ({ code }) => {
    let rows;
    try {
      rows = await supabase.select("jobs", {
        columns: SELECT,
        filters: [`code=ilike.${encodeURIComponent(safeTerm(code))}`],
        limit: 1,
      });
    } catch (error) {
      return fail(explain(error.message));
    }
    const data = rows[0];
    if (!data)
      return fail(
        session.signedIn
          ? `No posting with code ${code}. It may be hidden, completed, or the code may be wrong.`
          : "The board is private. Set VALEGARD_EMAIL and VALEGARD_PASSWORD to read it.",
      );
    return text(formatJob(data, { full: true }));
  },
);

server.registerTool(
  "list_rings",
  {
    title: "List the rings",
    description:
      "The distance bands beyond the Barrier: 1 nearest the city, 5 furthest out.",
    inputSchema: {},
  },
  async () => {
    if (!RINGS.length) return text("Ring names are unavailable.");
    return text(
      RINGS.map((r) => {
        const name = r.name?.trim();
        return `Ring ${NUMERALS[r.ring - 1] ?? r.ring}${name ? ` — ${name}` : " (unnamed)"}`;
      }).join("\n"),
    );
  },
);

// --- Admin only -------------------------------------------------------------

const jobFields = {
  title: z.string(),
  job_type: z.string().describe("Survey, Gathering, Hunt, Escort, Extraction…"),
  client: z.string(),
  destination: z.string(),
  threat: z.enum(["Unknown", "Low", "Moderate", "High", "Extreme"]),
  reward: z.string(),
  duration: z.string().describe("Free text, e.g. '4 days'."),
  ring: z.number().int().min(1).max(5).nullable().optional(),
  party_min: z.number().int().min(1).max(12).nullable().optional(),
  party_max: z.number().int().min(1).max(12).nullable().optional(),
  summary: z.string().nullable().optional(),
  objectives: z.array(z.string()).optional(),
  notice: z.string().nullable().optional(),
  status: z.enum(["open", "claimed", "completed", "expired"]).optional(),
  sort_order: z.number().int().optional(),
  is_visible: z
    .boolean()
    .optional()
    .describe("false drafts it without showing players."),
};

function registerAdminTools() {
  server.registerTool(
    "create_job",
    {
      title: "Post a job",
      description:
        "Add a posting to the job board. Set is_visible false to draft it where players cannot see it.",
      inputSchema: {
        code: z.string().describe("Unique code shown large on the tag, e.g. J-08."),
        ...jobFields,
      },
    },
    async (input) => {
      const row = { objectives: [], ...input };
      try {
        await supabase.insert("jobs", row);
      } catch (error) {
        return fail(explain(error.message));
      }
      return text(
        `Posted ${row.code} — ${row.title}.${
          row.is_visible === false ? " It is hidden until you show it." : ""
        }`,
      );
    },
  );

  server.registerTool(
    "update_job",
    {
      title: "Edit a posting",
      description:
        "Change fields on an existing posting. Only the fields you pass are touched.",
      inputSchema: {
        code: z.string().describe("Which posting to change."),
        ...Object.fromEntries(
          Object.entries(jobFields).map(([key, schema]) => [
            key,
            schema.optional(),
          ]),
        ),
      },
    },
    async ({ code, ...changes }) => {
      const patch = Object.fromEntries(
        Object.entries(changes).filter(([, value]) => value !== undefined),
      );
      if (!Object.keys(patch).length)
        return fail("Nothing to change — pass at least one field.");

      let data;
      try {
        data = await supabase.update("jobs", patch, [
          `code=ilike.${encodeURIComponent(safeTerm(code))}`,
        ]);
      } catch (error) {
        return fail(explain(error.message));
      }
      if (!data?.length) return fail(await explainNoRows(code));
      return text(`Updated ${data[0].code}: ${Object.keys(patch).join(", ")}.`);
    },
  );

  server.registerTool(
    "set_job_visibility",
    {
      title: "Show or hide a posting",
      description:
        "Put a posting on the public board, or take it off without deleting it.",
      inputSchema: {
        code: z.string(),
        visible: z.boolean().describe("true shows it to players."),
      },
    },
    async ({ code, visible }) => {
      let data;
      try {
        data = await supabase.update("jobs", { is_visible: visible }, [
          `code=ilike.${encodeURIComponent(safeTerm(code))}`,
        ]);
      } catch (error) {
        return fail(explain(error.message));
      }
      if (!data?.length) return fail(await explainNoRows(code));
      return text(
        `${data[0].code} is now ${visible ? "on the board" : "hidden"}.`,
      );
    },
  );
}

// ---------------------------------------------------------------------------

await signIn();
if (session.admin) {
  registerAdminTools();
  log(`Signed in as ${session.email} (admin). Posting tools enabled.`);
} else {
  log(session.problem ?? "Read-only session.");
}

await server.connect(new StdioServerTransport());
