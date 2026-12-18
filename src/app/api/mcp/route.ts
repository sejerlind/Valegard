/*
 * Remote MCP endpoint, so an assistant can be pointed at the deployed site
 * with nothing to install and no repository to clone.
 *
 * Read only, deliberately. It is reachable by anyone who has the URL, so it
 * is given exactly what the public job board already shows: visible,
 * unfinished postings. Hidden drafts and completed records stay out of it,
 * and row level security enforces that regardless of what this file asks
 * for. Posting still goes through the signed-in admin screens or the local
 * MCP server in mcp/, both of which can prove who is asking.
 *
 * Speaks JSON-RPC over HTTP directly rather than through the MCP SDK's
 * transport, which expects Node request and response objects that a route
 * handler does not have.
 */

import { NextResponse } from "next/server";
import { formatPartySize, type Job } from "@/lib/jobs";
import { formatRing, RINGS, ringNumeral } from "@/data/rings";
import { getSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const PROTOCOL_VERSION = "2024-11-05";

const SELECT =
  "id, code, title, job_type, client, destination, threat, reward, duration, " +
  "summary, objectives, notice, status, sort_order, is_visible, party_min, party_max, ring";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id",
};

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const TOOLS = [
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
    name: "list_rings",
    description:
      "The distance bands beyond the Barrier: ring 1 nearest the city, ring 5 furthest out.",
    inputSchema: { type: "object", properties: {} },
  },
];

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
): Promise<ToolResult> {
  const supabase = getSupabase();
  if (!supabase) return fail("The job board is not configured.");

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

    const { data, error } = await supabase
      .from("jobs")
      .select(SELECT)
      .eq("is_visible", true)
      .neq("status", "completed")
      .ilike("code", code)
      .maybeSingle();

    if (error) return fail(error.message);
    if (!data) return fail(`No posting on the board with code ${code}.`);
    return text(formatJob(data as unknown as Job, { full: true }));
  }

  if (name === "list_jobs") {
    let query = supabase
      .from("jobs")
      .select(SELECT)
      .eq("is_visible", true)
      .neq("status", "completed");

    if (typeof args.status === "string") query = query.eq("status", args.status);
    if (typeof args.ring === "number") query = query.eq("ring", args.ring);
    if (typeof args.threat === "string") query = query.eq("threat", args.threat);

    if (typeof args.search === "string") {
      const term = safeTerm(args.search);
      if (term)
        query = query.or(
          `title.ilike.%${term}%,client.ilike.%${term}%,destination.ilike.%${term}%`,
        );
    }

    const limit = typeof args.limit === "number" ? args.limit : 50;
    const { data, error } = await query
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true })
      .limit(limit);

    if (error) return fail(error.message);
    if (!data?.length) return text("No postings match.");
    return text(
      (data as unknown as Job[]).map((job) => formatJob(job)).join("\n\n"),
    );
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

    case "tools/list":
      return result(id, { tools: TOOLS });

    case "tools/call": {
      const name = String(params?.name ?? "");
      const args = (params?.arguments ?? {}) as Record<string, unknown>;
      try {
        return result(id, await callTool(name, args));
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

/** No server-initiated stream; clients fall back to plain POST. */
export async function GET() {
  return new NextResponse("Method Not Allowed", { status: 405, headers: CORS });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
