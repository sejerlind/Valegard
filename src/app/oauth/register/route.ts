import { NextResponse } from "next/server";
import { serviceRpc } from "@/lib/oauth";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

/**
 * RFC 7591 dynamic client registration. Clients are public and use PKCE,
 * so no secret is issued; the redirect_uris recorded here are what the
 * authorize endpoint will check a request against.
 */
export async function POST(request: Request) {
  let body: { redirect_uris?: string[]; client_name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Body must be JSON." },
      { status: 400, headers: CORS },
    );
  }

  const redirectUris = body.redirect_uris ?? [];
  if (!Array.isArray(redirectUris) || redirectUris.length === 0)
    return NextResponse.json(
      {
        error: "invalid_redirect_uri",
        error_description: "At least one redirect_uri is required.",
      },
      { status: 400, headers: CORS },
    );

  for (const uri of redirectUris) {
    let parsed: URL;
    try {
      parsed = new URL(uri);
    } catch {
      return NextResponse.json(
        { error: "invalid_redirect_uri", error_description: `Not a URL: ${uri}` },
        { status: 400, headers: CORS },
      );
    }
    // Anything but https would let a code be handed to a plaintext hop.
    const loopback =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !loopback)
      return NextResponse.json(
        {
          error: "invalid_redirect_uri",
          error_description: "redirect_uri must use https.",
        },
        { status: 400, headers: CORS },
      );
  }

  try {
    const clientId = await serviceRpc<string>("oauth_register_client", {
      p_name: body.client_name ?? null,
      p_redirect_uris: redirectUris,
    });

    return NextResponse.json(
      {
        client_id: clientId,
        client_name: body.client_name ?? undefined,
        redirect_uris: redirectUris,
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      },
      { status: 201, headers: CORS },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "server_error",
        error_description: error instanceof Error ? error.message : "Failed.",
      },
      { status: 500, headers: CORS },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
