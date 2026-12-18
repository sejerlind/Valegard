import { createHash } from "node:crypto";
import { isAdmin as isAdminFor, sessionForToken } from "@/lib/oauth";

/*
 * Write access for the remote MCP endpoint.
 *
 * A caller posts by sending their own Supabase sign-in as HTTP Basic auth.
 * The endpoint signs in as that person and makes the write with their
 * token, so row level security applies their permissions and nothing is
 * stored on the server: no shared secret, no service account, no
 * environment variables beyond the ones the site already needs.
 *
 * Removing someone's row from public.admins therefore revokes their
 * posting rights everywhere at once, this endpoint included.
 *
 * A connector config is static, so whatever it sends must be long-lived.
 * Access tokens expire within the hour and refresh tokens rotate on use,
 * which leaves the sign-in itself. Because that is the account's master
 * credential, a separate account used only for the connector is the tidy
 * way to limit what a leaked header would cost.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export type Access =
  /** No usable sign-in: the endpoint answers 401 and nothing is served. */
  | { signedIn: false; reason: string }
  /** A real account. canPost is false for players, true for admins. */
  | {
      signedIn: true;
      email: string | null;
      token: string;
      canPost: boolean;
      reason?: string;
    };

type CachedSession = {
  token: string;
  email: string;
  admin: boolean;
  expiresAt: number;
};

/*
 * Keyed by a hash of the credentials, never the credentials themselves, so
 * a warm lambda reuses a session instead of signing in on every call.
 */
const sessions = new Map<string, CachedSession>();

/*
 * Clients differ in how they present a configured credential: some send
 * it verbatim, others prepend a scheme of their own. Accept Basic,
 * Bearer, or a bare value, and decide by whether it decodes to
 * "email:password" rather than by the label on the front.
 */
function credentialsFrom(request: Request): { email: string; password: string } | null {
  const header = (request.headers.get("authorization") ?? "").trim();
  if (!header) return null;

  const encoded = header.replace(/^(?:Basic|Bearer)\s+/i, "").trim();
  if (!encoded) return null;

  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return null;
  }

  const separator = decoded.indexOf(":");
  if (separator === -1) return null;

  const email = decoded.slice(0, separator).trim();
  const password = decoded.slice(separator + 1);
  if (!email || !password || !email.includes("@")) return null;
  return { email, password };
}

async function signIn(
  email: string,
  password: string,
): Promise<{ token: string; email: string }> {
  const response = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      data?.msg ?? data?.error_description ?? "Could not sign in.",
    );

  return { token: data.access_token, email: data.user?.email ?? email };
}

/** Asks the database, through the same helper the website uses. */
async function isAdmin(token: string): Promise<boolean> {
  const response = await fetch(`${URL_BASE}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY!,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (!response.ok) return false;
  return (await response.json().catch(() => false)) === true;
}

/**
 * Who this request is, and whether they may post. A missing or rejected
 * sign-in is not an error: most callers are players who never configured
 * one, and they simply get the read-only tools.
 */
export async function resolveAccess(request: Request): Promise<Access> {
  /*
   * An OAuth bearer token is the preferred route: the person signed in on
   * our own page and no password was typed into a client's config. Try it
   * before falling back to Basic credentials.
   */
  const bearer = (request.headers.get("authorization") ?? "")
    .match(/^Bearer\s+(.+)$/i)?.[1]
    ?.trim();

  if (bearer) {
    const session = await sessionForToken(bearer).catch(() => null);
    if (session) {
      const admin = await isAdminFor(session.accessToken);
      return {
        signedIn: true,
        email: null,
        token: session.accessToken,
        canPost: admin,
        reason: admin
          ? undefined
          : "This account is not in the admins table, so it can read the board but not change it.",
      };
    }
  }

  const credentials = credentialsFrom(request);
  if (!credentials)
    return {
      signedIn: false,
      reason:
        "The Valegard board is private. Sign in through the connector, or send your login as an Authorization: Basic header.",
    };

  const key = createHash("sha256")
    .update(`${credentials.email}:${credentials.password}`)
    .digest("hex");

  const cached = sessions.get(key);
  if (cached && cached.expiresAt > Date.now() + 60_000)
    return {
      signedIn: true,
      email: cached.email,
      token: cached.token,
      canPost: cached.admin,
      reason: cached.admin
        ? undefined
        : `Signed in as ${cached.email}, but that account is not in the admins table, so it can read the board but not change it.`,
    };

  let session: { token: string; email: string };
  try {
    session = await signIn(credentials.email, credentials.password);
  } catch (error) {
    sessions.delete(key);
    return {
      signedIn: false,
      reason: error instanceof Error ? error.message : "Could not sign in.",
    };
  }

  const admin = await isAdmin(session.token);
  sessions.set(key, {
    ...session,
    admin,
    expiresAt: Date.now() + 55 * 60_000,
  });

  return {
    signedIn: true,
    email: session.email,
    token: session.token,
    canPost: admin,
    reason: admin
      ? undefined
      : `Signed in as ${session.email}, but that account is not in the admins table, so it can read the board but not change it.`,
  };
}

/** A read made as the signed-in person, so RLS decides what comes back. */
export async function selectJobs(token: string, query: string) {
  return authed(token, `jobs?${query}`, { method: "GET" });
}

// ---------------------------------------------------------------------------
// Writes, made as the signed-in person
// ---------------------------------------------------------------------------

async function authed(token: string, path: string, init: RequestInit) {
  const response = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: ANON_KEY!,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });

  const body = await response.text();
  const data = body ? JSON.parse(body) : null;
  if (!response.ok)
    throw new Error(data?.message ?? `${response.status} ${response.statusText}`);
  return data;
}

export async function insertJob(token: string, row: Record<string, unknown>) {
  return authed(token, "jobs", { method: "POST", body: JSON.stringify(row) });
}

export async function patchJob(
  token: string,
  code: string,
  patch: Record<string, unknown>,
) {
  return authed(token, `jobs?code=ilike.${encodeURIComponent(code)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** Reads as the signed-in person, so their hidden drafts are visible too. */
export async function findJobCode(
  token: string,
  code: string,
): Promise<string | null> {
  const rows = await authed(
    token,
    `jobs?select=code&code=ilike.${encodeURIComponent(code)}&limit=1`,
    { method: "GET" },
  );
  return rows?.[0]?.code ?? null;
}
