/*
 * Remote MCP endpoint, so an assistant can be pointed at the deployed site
 * with nothing to install and no repository to clone.
 *
 * The board is private, so every call needs an account: without one the
 * endpoint answers 401 and points at the authorization server. A player
 * gets the read tools, an admin also gets the posting ones, and both
 * reads and writes are made as that person, so row level security
 * applies their permissions. See src/lib/mcp-admin.ts.
 *
 * Speaks JSON-RPC over HTTP directly rather than through the MCP SDK's
 * transport, which expects Node request and response objects that a route
 * handler does not have.
 */

import { NextResponse } from "next/server";
import { issuer } from "@/lib/oauth";
import { formatPartySize, partyStanding, type Job } from "@/lib/jobs";
import { formatRing, RINGS, ringNumeral } from "@/data/rings";
import {
  findJobCode,
  insertJob,
  patchJob,
  resolveAccess,
  selectJobs,
  type Access,
} from "@/lib/mcp-admin";

export const dynamic = "force-dynamic";

const PROTOCOL_VERSION = "2024-11-05";

const SELECT =
  "id, code, title, job_type, client, destination, threat, reward, duration, " +
  "summary, objectives, notice, status, sort_order, is_visible, party_min, party_max, ring, " +
  "job_signups(user_id)";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};

/*
 * Points a client at the authorization server. Reading does not require a
 * token, so this is advertised rather than enforced with a 401: players
 * use the board anonymously and only posting needs an account.
 */
const authenticateHeader = (request: Request) => ({
  "WWW-Authenticate": `Bearer resource_metadata="${issuer(
    request,
  )}/.well-known/oauth-protected-resource"`,
});

/*
 * 401 rather than an empty answer: it is what tells a client to start the
 * OAuth flow, and it is the honest reply now that the board is private.
 */
const unauthorised = (request: Request, reason: string) =>
  NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32001, message: reason } },
    { status: 401, headers: { ...CORS, ...authenticateHeader(request) } },
  );

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const READ_TOOLS = [
  {
    name: "list_jobs",
    description:
      "List the job postings currently on the Valegard board. Optionally filter by ring, threat or a search term.",
    inputSchema: {
      type: "object",
      properties: {
        ring: {
          type: "integer",
          minimum: 1,
          maximum: 5,
          description: "Only postings in this distance band beyond the Barrier.",
        },
        threat: {
          type: "string",
          enum: ["Unknown", "Low", "Moderate", "High", "Extreme"],
        },
        status: { type: "string", enum: ["open", "claimed", "expired"] },
        search: {
          type: "string",
          description: "Match against title, client or destination.",
        },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: "get_job",
    description:
      "The full detail of one posting by its code, including the brief and objectives.",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "The posting code, e.g. J-04." },
      },
      required: ["code"],
    },
  },
  {
    name: "whoami",
    description:
      "Whether this session may post to the board, and which tools it therefore has.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_rings",
    description:
      "The distance bands beyond the Barrier: ring 1 nearest the city, ring 5 furthest out.",
    inputSchema: { type: "object", properties: {} },
  },
];

const JOB_PROPERTIES = {
  title: { type: "string" },
  job_type: {
    type: "string",
    description: "Survey, Gathering, Recovery, Hunt, Escort, Extraction…",
  },
  client: { type: "string" },
  destination: { type: "string" },
  threat: {
    type: "string",
    enum: ["Unknown", "Low", "Moderate", "High", "Extreme"],
  },
  reward: { type: "string" },
  duration: { type: "string", description: "Free text, e.g. '4 days'." },
  ring: {
    type: "integer",
    minimum: 1,
    maximum: 5,
    description: "1 nearest the city, 5 furthest beyond the Barrier.",
  },
  party_min: { type: "integer", minimum: 1, maximum: 12 },
  party_max: { type: "integer", minimum: 1, maximum: 12 },
  summary: { type: "string", description: "Shown when a player opens the brief." },
  objectives: { type: "array", items: { type: "string" } },
  notice: { type: "string", description: "Small-caps line along the bottom of the tag." },
  status: { type: "string", enum: ["open", "claimed", "completed", "expired"] },
  sort_order: { type: "integer", description: "Lower pins higher on the board." },
  is_visible: {
    type: "boolean",
    description: "false drafts it where players cannot see it.",
  },
} as const;

const WRITE_TOOLS = [
  {
    name: "create_job",
    description:
      "Add a posting to the board. Set is_visible false to draft it unseen.",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "Unique code, e.g. J-08." },
        ...JOB_PROPERTIES,
      },
      required: [
        "code",
        "title",
        "job_type",
        "client",
        "destination",
        "threat",
        "reward",
        "duration",
      ],
    },
  },
  {
    name: "update_job",
    description:
      "Change fields on an existing posting. Only the fields you pass are touched.",
    inputSchema: {
      type: "object",
      properties: { code: { type: "string" }, ...JOB_PROPERTIES },
      required: ["code"],
    },
  },
  {
    name: "set_job_visibility",
    description:
      "Put a posting on the public board, or take it off without deleting it.",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string" },
        visible: { type: "boolean" },
      },
      required: ["code", "visible"],
    },
  },
];

const WRITE_TOOL_NAMES = new Set(WRITE_TOOLS.map((tool) => tool.name));

function formatJob(job: Job, { full = false } = {}): string {
  const lines = [
    `${job.code} — ${job.title}${job.status !== "open" ? `  [${job.status}]` : ""}`,
    `  Type: ${job.job_type}`,
    `  Client: ${job.client}`,
    `  Destination: ${job.destination}`,
  ];

  const ring = formatRing(job.ring);
  if (ring) lines.push(`  ${ring}`);
  lines.push(`  Threat: ${job.threat}`);

  const party = formatPartySize(job);
  if (party) lines.push(`  Party: ${party}`);

  lines.push(`  Duration: ${job.duration}`, `  Reward: ${job.reward}`);
  const signups = partyStanding(job);
  if (signups.count > 0) lines.push(`  Signed up: ${signups.label}`);

  if (full) {
    if (job.summary) lines.push("", `  ${job.summary}`);
    if (job.objectives?.length) {
      lines.push("", "  Objectives:");
      for (const objective of job.objectives) lines.push(`    - ${objective}`);
    }
    if (job.notice) lines.push("", `  ${job.notice}`);
  }

  return lines.join("\n");
}

/** Postgres errors are terse; name the ones a caller can act on. */
function describeWriteError(error: unknown, code: string): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("jobs_code_key"))
    return `The code ${code} is already taken — every posting needs a unique one.`;
  if (message.includes("jobs_party_size_check"))
    return "Party size must be 1–12, and the minimum cannot exceed the maximum.";
  if (message.includes("jobs_ring_check")) return "Ring must be 1–5.";
  if (message.includes("row-level security"))
    return "The database refused the write — this account is not an admin.";
  return message;
}

/** PostgREST reads these as filter syntax, so they cannot reach a query. */
const safeTerm = (value: string) => value.replace(/[*(),.:]/g, " ").trim();

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const text = (body: string): ToolResult => ({
  content: [{ type: "text", text: body }],
});
const fail = (body: string): ToolResult => ({
  content: [{ type: "text", text: body }],
  isError: true,
});

async function callTool(
  name: string,
  args: Record<string, unknown>,
  access: Access & { signedIn: true },
): Promise<ToolResult> {
  if (name === "whoami") {
    return text(
      access.canPost
        ? [
            `Signed in${access.email ? ` as ${access.email}` : ""}, and this account may post.`,
            "",
            "Available: list_jobs, get_job, list_rings, create_job, update_job, set_job_visibility.",
          ].join("\n")
        : [
            "Signed in, read-only.",
            access.reason ?? "",
            "",
            "Available: list_jobs, get_job, list_rings.",
          ].join("\n"),
    );
  }

  /*
   * Re-checked here rather than trusting that the tool was listed: a
   * caller can ask for any name regardless of what tools/list returned.
   */
  if (WRITE_TOOL_NAMES.has(name) && !access.canPost)
    return fail(`Posting is not available for this session. ${access.reason}`);

  if (name === "create_job") {
    // Repeats the guard above so the type narrows, and so a future write
    // tool cannot reach the database by being added without one.
    if (!access.canPost)
      return fail(access.reason ?? "This account cannot post.");

    const { code, ...rest } = args as Record<string, unknown> & { code: string };
    try {
      await insertJob(access.token, { objectives: [], code, ...rest });
    } catch (error) {
      return fail(describeWriteError(error, String(code)));
    }
    return text(
      `Posted ${code} — ${String(rest.title ?? "")}.${
        rest.is_visible === false ? " It is hidden until you show it." : ""
      }`,
    );
  }

  if (name === "update_job" || name === "set_job_visibility") {
    if (!access.canPost)
      return fail(access.reason ?? "This account cannot post.");

    const code = String(args.code ?? "").trim();
    if (!code) return fail("Give the code of the posting to change.");

    const patch =
      name === "set_job_visibility"
        ? { is_visible: Boolean(args.visible) }
        : Object.fromEntries(
            Object.entries(args).filter(
              ([key, value]) => key !== "code" && value !== undefined,
            ),
          );

    if (!Object.keys(patch).length)
      return fail("Nothing to change — pass at least one field.");

    let rows;
    try {
      rows = await patchJob(access.token, code, patch);
    } catch (error) {
      return fail(describeWriteError(error, code));
    }

    if (!rows?.length) {
      const exists = await findJobCode(access.token, code).catch(() => null);
      return fail(
        exists
          ? `${exists} exists, but the database refused the change.`
          : `No posting with code ${code}.`,
      );
    }

    return name === "set_job_visibility"
      ? text(
          `${rows[0].code} is now ${args.visible ? "on the board" : "hidden"}.`,
        )
      : text(`Updated ${rows[0].code}: ${Object.keys(patch).join(", ")}.`);
  }

  if (name === "list_rings") {
    return text(
      RINGS.map((r) => {
        const named = r.name.trim();
        return `Ring ${ringNumeral(r.ring)}${named ? ` — ${named}` : " (unnamed)"}`;
      }).join("\n"),
    );
  }

  if (name === "get_job") {
    const code = safeTerm(String(args.code ?? ""));
    if (!code) return fail("Give a posting code, e.g. J-04.");

    let rows: Job[];
    try {
      rows = (await selectJobs(
        access.token,
        `select=${encodeURIComponent(SELECT)}&status=neq.completed` +
          `&code=ilike.${encodeURIComponent(code)}&limit=1`,
      )) as Job[];
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Lookup failed.");
    }

    if (!rows.length) return fail(`No posting on the board with code ${code}.`);
    return text(formatJob(rows[0], { full: true }));
  }

  if (name === "list_jobs") {
    const parts = [
      `select=${encodeURIComponent(SELECT)}`,
      typeof args.status === "string"
        ? `status=eq.${args.status}`
        : "status=neq.completed",
    ];
    if (typeof args.ring === "number") parts.push(`ring=eq.${args.ring}`);
    if (typeof args.threat === "string") parts.push(`threat=eq.${args.threat}`);

    if (typeof args.search === "string") {
      const term = safeTerm(args.search);
      if (term) {
        const like = encodeURIComponent(`*${term}*`);
        parts.push(
          `or=(title.ilike.${like},client.ilike.${like},destination.ilike.${like})`,
        );
      }
    }

    parts.push("order=sort_order.asc,code.asc");
    parts.push(`limit=${typeof args.limit === "number" ? args.limit : 50}`);

    let rows: Job[];
    try {
      rows = (await selectJobs(access.token, parts.join("&"))) as Job[];
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Lookup failed.");
    }

    if (!rows.length) return text("No postings match.");
    return text(rows.map((job) => formatJob(job)).join("\n\n"));
  }

  return fail(`Unknown tool: ${name}`);
}

// ---------------------------------------------------------------------------
// JSON-RPC
// ---------------------------------------------------------------------------

type RpcRequest = { jsonrpc: "2.0"; id?: number | string; method: string; params?: Record<string, unknown> };

const result = (id: number | string | undefined, value: unknown) =>
  NextResponse.json({ jsonrpc: "2.0", id, result: value }, { headers: CORS });

const rpcError = (
  id: number | string | undefined,
  code: number,
  message: string,
) =>
  NextResponse.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    { headers: CORS },
  );

export async function POST(request: Request) {
  let body: RpcRequest;
  try {
    body = await request.json();
  } catch {
    return rpcError(undefined, -32700, "Parse error");
  }

  const { id, method, params } = body;

  /*
   * Every method needs an account, the handshake included. Answering
   * initialize without one is what made Claude report that the server
   * "did not ask for login", and it would no longer be true: the board
   * is private, so there is nothing to serve a stranger.
   */
  const access = await resolveAccess(request);
  if (!access.signedIn && method !== "notifications/initialized")
    return unauthorised(request, access.reason);

  switch (method) {
    case "initialize":
      return result(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "valegard", version: "1.0.0" },
        instructions:
          "The job board of Valegard, a D&D campaign. Read-only: it answers questions about postings currently on the board.",
      });

    // Notifications carry no id and expect no body.
    case "notifications/initialized":
    case "notifications/cancelled":
      return new NextResponse(null, { status: 202, headers: CORS });

    case "ping":
      return result(id, {});

    case "tools/list": {
      if (!access.signedIn) return unauthorised(request, access.reason);
      return result(id, {
        tools: access.canPost ? [...READ_TOOLS, ...WRITE_TOOLS] : READ_TOOLS,
      });
    }

    case "tools/call": {
      const name = String(params?.name ?? "");
      const args = (params?.arguments ?? {}) as Record<string, unknown>;
      try {
        if (!access.signedIn) return unauthorised(request, access.reason);
        return result(id, await callTool(name, args, access));
      } catch (error) {
        return result(
          id,
          fail(error instanceof Error ? error.message : "Tool failed."),
        );
      }
    }

    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

/**
 * No server-initiated stream, so clients fall back to plain POST. The
 * challenge header is included so a client probing here can discover the
 * authorization server.
 */
export async function GET(request: Request) {
  return new NextResponse("Method Not Allowed", {
    status: 405,
    headers: { ...CORS, ...authenticateHeader(request) },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
