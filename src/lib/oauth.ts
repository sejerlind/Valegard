import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/*
 * OAuth 2.1 authorization server for the remote MCP endpoint.
 *
 * Claude registers itself, sends the person here to sign in, and gets a
 * token. We are a front for Supabase rather than an identity provider: the
 * grant keeps the person's Supabase refresh token, so a write is made with
 * a freshly minted token *for that person* and row level security stays
 * the only thing deciding what may change.
 *
 * Our own tokens never touch the database in the clear; only SHA-256
 * hashes are stored, so the table is useless to anyone who reads it.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const SCOPE = "mcp";
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const base64url = (buffer: Buffer) => buffer.toString("base64url");
export const sha256 = (value: string) =>
  base64url(createHash("sha256").update(value).digest());
export const randomToken = () => base64url(randomBytes(32));

/** Constant-time compare of two base64url strings of equal length. */
export function sameDigest(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  return sameDigest(sha256(verifier), challenge);
}

/** The public origin of this deployment, as the request arrived. */
export function issuer(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------

export async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
  bearer?: string,
): Promise<T> {
  const response = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY!,
      Authorization: `Bearer ${bearer ?? ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });

  const body = await response.text();
  const data = body ? JSON.parse(body) : null;
  if (!response.ok)
    throw new Error(data?.message ?? `${response.status} ${response.statusText}`);
  return data as T;
}

export type SupabaseSession = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user?: { id: string; email?: string };
};

export async function signInWithPassword(
  email: string,
  password: string,
): Promise<SupabaseSession> {
  const response = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.msg ?? data?.error_description ?? "Could not sign in.");
  return data as SupabaseSession;
}

export async function refreshSession(
  refreshToken: string,
): Promise<SupabaseSession> {
  const response = await fetch(
    `${URL_BASE}/auth/v1/token?grant_type=refresh_token`,
    {
      method: "POST",
      headers: { apikey: ANON_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    },
  );

  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.msg ?? data?.error_description ?? "Session expired.");
  return data as SupabaseSession;
}

export async function isAdmin(accessToken: string): Promise<boolean> {
  try {
    return (await rpc<boolean>("is_admin", {}, accessToken)) === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Turning one of our tokens back into a Supabase session
// ---------------------------------------------------------------------------

type Live = { accessToken: string; userId: string; expiresAt: number };

/*
 * Supabase access tokens last about an hour, so a warm lambda keeps the
 * minted one rather than refreshing per call. Refresh tokens rotate on
 * use, and the new one is written back, so refreshing twice from the same
 * stored value is what we are avoiding here as much as the latency.
 */
const live = new Map<string, Live>();

export type TokenHolder = { userId: string; accessToken: string };

export async function sessionForToken(
  token: string,
): Promise<TokenHolder | null> {
  const hash = sha256(token);

  const cached = live.get(hash);
  if (cached && cached.expiresAt > Date.now() + 60_000)
    return { userId: cached.userId, accessToken: cached.accessToken };

  const rows = await rpc<
    { user_id: string; supabase_refresh: string; expired: boolean }[]
  >("oauth_lookup_token", { p_access_hash: hash }).catch(() => null);

  const row = rows?.[0];
  if (!row || row.expired) return null;

  let session: SupabaseSession;
  try {
    session = await refreshSession(row.supabase_refresh);
  } catch {
    live.delete(hash);
    return null;
  }

  await rpc("oauth_update_refresh", {
    p_access_hash: hash,
    p_supabase_refresh: session.refresh_token,
  }).catch(() => undefined);

  live.set(hash, {
    accessToken: session.access_token,
    userId: row.user_id,
    expiresAt: Date.now() + (session.expires_in ?? 3600) * 1000,
  });

  return { userId: row.user_id, accessToken: session.access_token };
}
