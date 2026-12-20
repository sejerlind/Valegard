import { NextResponse } from "next/server";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  SCOPE,
  randomToken,
  serviceRpc,
  sha256,
  verifyPkce,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const oauthError = (
  error: string,
  description: string,
  status = 400,
) =>
  NextResponse.json(
    { error, error_description: description },
    { status, headers: { ...CORS, "Cache-Control": "no-store" } },
  );

/** Mints our token pair and records it against the person's Supabase session. */
async function issue(
  clientId: string,
  userId: string,
  supabaseRefresh: string,
) {
  const accessToken = randomToken();
  const refreshToken = randomToken();
  const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000);

  await serviceRpc("oauth_save_token", {
    p_access_hash: sha256(accessToken),
    p_refresh_hash: sha256(refreshToken),
    p_client_id: clientId,
    p_user_id: userId,
    p_supabase_refresh: supabaseRefresh,
    p_expires_at: expiresAt.toISOString(),
  });

  return NextResponse.json(
    {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: SCOPE,
    },
    { headers: { ...CORS, "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  /* The spec says form encoding; accept JSON too, since clients differ. */
  let form: Record<string, string> = {};
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      form = await request.json();
    } else {
      const body = await request.formData();
      for (const [key, value] of body.entries()) form[key] = String(value);
    }
  } catch {
    return oauthError("invalid_request", "Could not read the request body.");
  }

  const grantType = form.grant_type;

  // -- authorization_code ---------------------------------------------------
  if (grantType === "authorization_code") {
    const { code, code_verifier: verifier, client_id: clientId } = form;
    if (!code || !verifier || !clientId)
      return oauthError(
        "invalid_request",
        "code, code_verifier and client_id are required.",
      );

    let rows;
    try {
      rows = await serviceRpc<
        {
          client_id: string;
          redirect_uri: string;
          code_challenge: string;
          user_id: string;
          supabase_refresh: string;
        }[]
      >("oauth_take_code", { p_code: code });
    } catch (error) {
      return oauthError(
        "server_error",
        error instanceof Error ? error.message : "Failed.",
        500,
      );
    }

    const grant = rows?.[0];
    if (!grant)
      return oauthError("invalid_grant", "That code is unknown or expired.");

    if (grant.client_id !== clientId)
      return oauthError("invalid_grant", "That code belongs to another client.");

    if (form.redirect_uri && form.redirect_uri !== grant.redirect_uri)
      return oauthError("invalid_grant", "redirect_uri does not match.");

    if (!verifyPkce(verifier, grant.code_challenge))
      return oauthError("invalid_grant", "PKCE verification failed.");

    return issue(grant.client_id, grant.user_id, grant.supabase_refresh);
  }

  // -- refresh_token --------------------------------------------------------
  if (grantType === "refresh_token") {
    const refreshToken = form.refresh_token;
    if (!refreshToken)
      return oauthError("invalid_request", "refresh_token is required.");

    let rows;
    try {
      rows = await serviceRpc<
        { client_id: string; user_id: string; supabase_refresh: string }[]
      >("oauth_take_refresh", { p_refresh_hash: sha256(refreshToken) });
    } catch (error) {
      return oauthError(
        "server_error",
        error instanceof Error ? error.message : "Failed.",
        500,
      );
    }

    const grant = rows?.[0];
    if (!grant)
      return oauthError("invalid_grant", "That refresh token is not valid.");

    if (form.client_id && form.client_id !== grant.client_id)
      return oauthError("invalid_grant", "Wrong client for that token.");

    return issue(grant.client_id, grant.user_id, grant.supabase_refresh);
  }

  return oauthError(
    "unsupported_grant_type",
    `Unsupported grant_type: ${grantType ?? "(none)"}`,
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
