import { constants } from "node:fs";
import { access, chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  ChatGptAuthError,
  PLAN_SCOPE,
  configuredClientId,
  newHostId,
  refreshIsDead,
  refreshTokens,
  type TokenResponse,
} from "@/lib/chatgpt";

/*
 * Where a person's ChatGPT credential lives.
 *
 * This is the one genuinely sensitive thing the feature introduces, and it
 * is deliberately the odd one out in this codebase: everything else here
 * ends up in Postgres behind row level security, and this does not. The
 * reason is in OpenAI's own rules for the flow — the tokens must stay in
 * protected local or self-hosted runtime storage and out of browser
 * storage, and they are the person's own ChatGPT credential rather than
 * campaign data that RLS has an opinion about. So they go in one file,
 * owner-only, written atomically, next to nothing else.
 *
 * That also decides where the feature runs. A file store needs a writable
 * disk that survives between requests, which a local `next dev` has and a
 * Vercel lambda does not. Serving this from Vercel means both a registered
 * client id (see src/lib/chatgpt.ts) and a `Store` backed by the database,
 * in the shape the OAuth tables already use: no policies, a few gated
 * `security definer` functions, the server secret as the gate.
 *
 * Records are keyed by Supabase user id, so the local case is just the
 * multi-user case with one entry in it.
 */

export type Credential = {
  email: string | null;
  issuer: string;
  subject: string;
  client_id: string;
  ext_agent_host_id: string;
  id_token: string;
  access_token: string;
  refresh_token: string;
  token_type: string;
  /** Absolute, unlike the `expires_in` it is derived from. */
  expires_at: number;
  scopes: string[];
  saved_at: string;
};

type StoreFile = {
  host_id: string;
  accounts: Record<string, Credential>;
};

const EMPTY: StoreFile = { host_id: "", accounts: {} };

const storePath = () =>
  process.env.VALEGARD_CHATGPT_STORE?.trim() ||
  join(homedir(), ".valegard", "chatgpt.json");

/*
 * One in-process copy, because a warm dev server reads this on every chat
 * turn and the file is the slow part. Writes always go to disk first.
 */
let cached: StoreFile | null = null;

async function load(): Promise<StoreFile> {
  if (cached) return cached;

  try {
    const text = await readFile(storePath(), "utf8");
    const parsed = JSON.parse(text) as Partial<StoreFile>;
    cached = {
      host_id: parsed.host_id ?? "",
      accounts: parsed.accounts ?? {},
    };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code && code !== "ENOENT")
      throw new ChatGptAuthError(
        "store_unreadable",
        `Could not read ${storePath()}: ${(error as Error).message}`,
        500,
      );
    cached = { ...EMPTY };
  }

  return cached;
}

async function save(file: StoreFile): Promise<void> {
  const path = storePath();
  const temporary = `${path}.${process.pid}.tmp`;

  try {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    /* Written then renamed, so a crash mid-write cannot leave a half file
       where a credential used to be. */
    await writeFile(temporary, JSON.stringify(file, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    await rename(temporary, path);
    /* No-op on Windows, which has no POSIX mode bits; the file still lands
       under the user's own profile directory. */
    await chmod(path, 0o600).catch(() => undefined);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM")
      throw new ChatGptAuthError(
        "store_read_only",
        "This deployment has no writable disk for the ChatGPT credential " +
          "store. Sign in with ChatGPT works when the site is run locally; " +
          "a hosted deployment needs a database-backed store.",
        500,
      );
    throw error;
  }

  cached = file;
}

/** The host id, minted and written once and the same from then on. */
export async function hostId(): Promise<string> {
  const file = await load();
  if (file.host_id) return file.host_id;

  const next = { ...file, host_id: newHostId() };
  await save(next);
  return next.host_id;
}

export async function readCredential(
  userId: string,
): Promise<Credential | null> {
  const file = await load();
  return file.accounts[userId] ?? null;
}

export async function writeCredential(
  userId: string,
  credential: Credential,
): Promise<void> {
  const file = await load();
  await save({
    ...file,
    accounts: { ...file.accounts, [userId]: credential },
  });
}

export async function clearCredential(userId: string): Promise<void> {
  const file = await load();
  if (!file.accounts[userId]) return;

  const accounts = { ...file.accounts };
  delete accounts[userId];
  await save({ ...file, accounts });
}

/** Turns a token response into the record we keep. */
export function credentialFrom(args: {
  tokens: TokenResponse;
  clientId: string;
  hostId: string;
  subject: string;
  email: string | null;
  issuer: string;
  /** Kept when a refresh reply leaves the ID token out. */
  previousIdToken?: string;
}): Credential {
  const scopes = (args.tokens.scope ?? "").split(" ").filter(Boolean);

  return {
    email: args.email,
    issuer: args.issuer,
    subject: args.subject,
    client_id: args.clientId,
    ext_agent_host_id: args.hostId,
    id_token: args.tokens.id_token ?? args.previousIdToken ?? "",
    access_token: args.tokens.access_token,
    refresh_token: args.tokens.refresh_token ?? "",
    token_type: args.tokens.token_type ?? "Bearer",
    expires_at: Date.now() + (args.tokens.expires_in ?? 3600) * 1000,
    scopes,
    saved_at: new Date().toISOString(),
  };
}

export const hasPlanUsage = (credential: Credential) =>
  credential.scopes.includes(PLAN_SCOPE);

// ---------------------------------------------------------------------------
// Keeping the access token usable
// ---------------------------------------------------------------------------

/* Refresh tokens rotate, so two concurrent refreshes would spend the same
   one and the loser would be holding a dead token. One per person at a
   time, and the second caller waits on the first. */
const inFlight = new Map<string, Promise<Credential>>();

const EXPIRY_MARGIN_MS = 60_000;

/**
 * The credential, with a token good for at least another minute. Refreshes
 * when it needs to, replacing access token, expiry, scopes and the rotated
 * refresh token together, which is the only way the next refresh works.
 *
 * Returns null when there is nothing stored, and throws
 * `ChatGptAuthError("reauthorize")` when the refresh token is spent — the
 * one case the person has to go through sign-in again to fix. A network
 * failure is *not* that case and leaves the credential where it is.
 */
export async function usableCredential(
  userId: string,
): Promise<Credential | null> {
  const stored = await readCredential(userId);
  if (!stored) return null;

  if (stored.expires_at > Date.now() + EXPIRY_MARGIN_MS) return stored;
  if (!stored.refresh_token)
    throw new ChatGptAuthError(
      "reauthorize",
      "This ChatGPT sign-in has no refresh token. Sign in again.",
      401,
    );

  const pending = inFlight.get(userId);
  if (pending) return pending;

  const attempt = (async (): Promise<Credential> => {
    let tokens: TokenResponse;
    try {
      tokens = await refreshTokens({
        /* Never the dynamic placeholder: the issued id is the only one the
           refresh grant accepts. */
        clientId: configuredClientId() ?? stored.client_id,
        refreshToken: stored.refresh_token,
      });
    } catch (error) {
      if (error instanceof ChatGptAuthError && refreshIsDead(error.code)) {
        await clearCredential(userId);
        throw new ChatGptAuthError(
          "reauthorize",
          "This ChatGPT sign-in has expired. Sign in again.",
          401,
        );
      }
      /* Anything else is temporary — a timeout, a 5xx. Keep the credential
         and let the caller report a failure. */
      throw error;
    }

    const next = credentialFrom({
      tokens,
      clientId: stored.client_id,
      hostId: stored.ext_agent_host_id,
      subject: stored.subject,
      email: stored.email,
      issuer: stored.issuer,
      previousIdToken: stored.id_token,
    });

    /* A refresh that answers without a scope list has not changed the
       grant, so keep the scopes we were granted at sign-in. */
    if (next.scopes.length === 0) next.scopes = stored.scopes;
    if (!next.refresh_token) next.refresh_token = stored.refresh_token;

    await writeCredential(userId, next);
    return next;
  })();

  inFlight.set(userId, attempt);
  try {
    return await attempt;
  } finally {
    inFlight.delete(userId);
  }
}

/** Reported to the page, with nothing secret in it. */
export type ChatGptStatus = {
  connected: boolean;
  email: string | null;
  planUsage: boolean;
  /** Set when the store cannot work where this is deployed. */
  unavailable: string | null;
};

export async function statusFor(userId: string): Promise<ChatGptStatus> {
  try {
    const credential = await readCredential(userId);
    if (!credential)
      return {
        connected: false,
        email: null,
        planUsage: false,
        /* Said here rather than discovered halfway through a sign-in. */
        unavailable: await storeUnavailableReason(),
      };

    return {
      connected: true,
      email: credential.email,
      planUsage: hasPlanUsage(credential),
      unavailable: null,
    };
  } catch (error) {
    if (error instanceof ChatGptAuthError)
      return {
        connected: false,
        email: null,
        planUsage: false,
        unavailable: error.message,
      };
    throw error;
  }
}

/**
 * Why a sign-in would fail before anyone starts one, or null if it would
 * not. Only the two conditions that are certain: a serverless runtime with
 * a read-only disk, and a directory this process cannot write to.
 */
async function storeUnavailableReason(): Promise<string | null> {
  const path = storePath();

  try {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await access(dirname(path), constants.W_OK);
  } catch {
    return (
      `Sign in with ChatGPT needs a writable credential store, and ` +
      `${dirname(path)} cannot be written to. It works when the site is ` +
      `run locally; a hosted deployment needs a database-backed store.`
    );
  }

  return null;
}
