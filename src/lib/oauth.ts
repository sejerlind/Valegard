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
 * hashes are stored, so a leak of the table would not let anyone call this
 * API. The Supabase refresh token in each row *is* stored as it came, and
 * that one is a live credential: oauth_tokens is the most sensitive table
 * here, not the least. Nothing but the gated functions can reach it.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/*
 * The helper functions in the database are reachable with the publishable
 * key, because that is the key this server holds, so each one asks for a
 * secret only this server knows. See
 * supabase/migrations/2026-12-20_oauth_server_secret.sql.
 */
const OAUTH_SECRET = process.env.VALEGARD_OAUTH_SECRET;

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

/**
 * An RPC only this server is allowed to make. The gated functions take the
 * shared secret as `p_secret` and refuse anyone who cannot present it, which
 * is what keeps them closed while the grant to `anon` stays in place.
 *
 * Not for `oauth_create_code` or `is_admin`: those take the caller's own
 * access token and read auth.uid(), so the bearer is already the gate.
 */
export async function serviceRpc<T>(
  name: string,
  args: Record<string, unknown>,
  bearer?: string,
): Promise<T> {
  /* Warned on use rather than on import, so a build without the secret in
     the environment stays quiet while a live request does not. */
  if (!OAUTH_SECRET)
    console.warn(
      `${name}: VALEGARD_OAUTH_SECRET is not set. Safe only while the gate in ` +
        "server_secrets is unarmed; once armed, every OAuth call is refused.",
    );

  return rpc<T>(name, { ...args, p_secret: OAUTH_SECRET ?? null }, bearer);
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

  const rows = await serviceRpc<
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

  await serviceRpc("oauth_update_refresh", {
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
