import { NextResponse } from "next/server";
import {
  randomToken,
  rpc,
  serviceRpc,
  signInWithPassword,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

/**
 * Completes the authorize step: signs the person in, records a one-time
 * code against *their* account, and returns where to send them back.
 *
 * The code is created with their own access token, so the database ties it
 * to auth.uid() rather than to anything this handler claims.
 */
export async function POST(request: Request) {
  let body: Record<string, string>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed request." }, { status: 400 });
  }

  const { email, password, client_id, redirect_uri, code_challenge, state } =
    body;

  if (!email || !password || !client_id || !redirect_uri || !code_challenge)
    return NextResponse.json({ error: "Missing details." }, { status: 400 });

  // Re-check the redirect here too: the page's check is not a gate on its own.
  let registered: string[] | null = null;
  try {
    registered = await serviceRpc<string[] | null>("oauth_client_redirects", {
      p_client_id: client_id,
    });
  } catch {
    registered = null;
  }
  if (!registered?.includes(redirect_uri))
    return NextResponse.json(
      { error: "That application is not registered for this address." },
      { status: 400 },
    );

  let session;
  try {
    session = await signInWithPassword(email, password);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not sign in." },
      { status: 401 },
    );
  }

  const code = randomToken();
  try {
    await rpc(
      "oauth_create_code",
      {
        p_code: code,
        p_client_id: client_id,
        p_redirect_uri: redirect_uri,
        p_code_challenge: code_challenge,
        p_supabase_refresh: session.refresh_token,
      },
      session.access_token,
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not record the grant.",
      },
      { status: 500 },
    );
  }

  const destination = new URL(redirect_uri);
  destination.searchParams.set("code", code);
  if (state) destination.searchParams.set("state", state);

  return NextResponse.json({ redirect: destination.toString() });
}
