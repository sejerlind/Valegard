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
import { resolveAccess } from "@/lib/mcp-admin";
/* The tools themselves live in lib, because /chat serves the same ones. */
import { callTool, fail, READ_TOOLS, WRITE_TOOLS } from "@/lib/board-tools";

export const dynamic = "force-dynamic";

const PROTOCOL_VERSION = "2024-11-05";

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
