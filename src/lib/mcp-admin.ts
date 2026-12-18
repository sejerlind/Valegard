import { createHash, timingSafeEqual } from "node:crypto";

/*
 * Write access for the remote MCP endpoint.
 *
 * A caller proves itself with a shared token in the Authorization header.
 * The token only decides whether the posting tools are offered — it grants
 * nothing by itself. The actual write is made as a real Supabase account,
 * so row level security still decides what may change, exactly as it does
 * for the website and the local MCP server. A token leak cannot do more
 * than that account is an admin for, and revoking it is one env var.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Compares without leaking length or position through timing. */
function sameSecret(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export type WriteAccess =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Whether this request may post. Absent or wrong tokens are simply
 * read-only; nothing is treated as an error, since most callers are
 * players who never configured one.
 */
export function checkWriteAccess(request: Request): WriteAccess {
  const expected = process.env.VALEGARD_MCP_TOKEN;
  if (!expected)
    return {
      allowed: false,
      reason: "Posting is not enabled on this deployment (no VALEGARD_MCP_TOKEN set).",
    };

  const header = request.headers.get("authorization") ?? "";
  const provided = header.replace(/^Bearer\s+/i, "").trim();
  if (!provided)
    return {
      allowed: false,
      reason:
        "No token supplied, so this is a read-only session. Add an Authorization header to post.",
    };

  if (!sameSecret(provided, expected))
    return { allowed: false, reason: "That token is not valid." };

  if (!process.env.VALEGARD_MCP_EMAIL || !process.env.VALEGARD_MCP_PASSWORD)
    return {
      allowed: false,
      reason:
        "The token is valid, but no posting account is configured (VALEGARD_MCP_EMAIL / VALEGARD_MCP_PASSWORD).",
    };

  return { allowed: true };
}

/*
 * Access tokens last about an hour. Caching one in module scope means a
 * warm lambda reuses it instead of signing in on every call; a cold start
 * simply signs in again.
 */
let cached: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const response = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: process.env.VALEGARD_MCP_EMAIL,
      password: process.env.VALEGARD_MCP_PASSWORD,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    cached = null;
    throw new Error(
      data?.msg ?? data?.error_description ?? "Could not sign in to post.",
    );
  }

  cached = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return cached.token;
}

async function authed(path: string, init: RequestInit) {
  const token = await accessToken();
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

export async function insertJob(row: Record<string, unknown>) {
  return authed("jobs", { method: "POST", body: JSON.stringify(row) });
}

export async function patchJob(code: string, patch: Record<string, unknown>) {
  return authed(`jobs?code=ilike.${encodeURIComponent(code)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** Reads as the posting account, so hidden drafts are visible too. */
export async function findJobCode(code: string): Promise<string | null> {
  const rows = await authed(
    `jobs?select=code&code=ilike.${encodeURIComponent(code)}&limit=1`,
    { method: "GET" },
  );
  return rows?.[0]?.code ?? null;
}
