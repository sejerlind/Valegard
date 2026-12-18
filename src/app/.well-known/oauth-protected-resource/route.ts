import { NextResponse } from "next/server";
import { SCOPE, issuer } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** RFC 9728: tells a client which authorization server guards /api/mcp. */
export async function GET(request: Request) {
  const base = issuer(request);
  return NextResponse.json(
    {
      resource: `${base}/api/mcp`,
      authorization_servers: [base],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ["header"],
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    },
  });
}
