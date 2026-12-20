import {
  createHash,
  createPublicKey,
  randomBytes,
  randomUUID,
  verify as verifySignature,
  type JsonWebKey as CryptoJwk,
} from "node:crypto";

/*
 * Sign in with ChatGPT — the protocol half.
 *
 * This is the "token sharing" flow OpenAI documents for open-source and
 * locally hosted apps: the person signs in with their own ChatGPT account
 * and the app makes Responses API calls billed to *their* plan. There is no
 * API key and no client secret anywhere in it, which is why it fits this
 * codebase at all — see docs/architecture.md on the absence of privileged
 * keys. What it costs instead is that the credential it hands back is the
 * person's own, so it never goes near the browser; it lives server-side in
 * the store next door and the chat route is the only thing that reads it.
 *
 * Two shapes of client, chosen by VALEGARD_CHATGPT_CLIENT_ID:
 *
 *   unset   The documented open-source path. The first authorize request
 *           goes out as `dynamic_agent_client` and the callback hands back
 *           a real `oaiapp_...` id that we keep. The redirect must be an
 *           HTTP loopback on 127.0.0.1, so this works when the site is run
 *           locally, not when it is served from Vercel.
 *
 *   set     A client registered at platform.openai.com/oauth-apps, which is
 *           what a remotely hosted deployment needs. Same flow otherwise,
 *           with the deployment's own https callback.
 *
 * Docs: https://developers.openai.com/siwc/token-sharing-open-source
 */

export const AUTH_ORIGIN = "https://auth.openai.com";
export const AUTHORIZE_URL = `${AUTH_ORIGIN}/api/accounts/authorize`;
export const TOKEN_URL = `${AUTH_ORIGIN}/api/accounts/oauth/token`;
export const DISCOVERY_URL = `${AUTH_ORIGIN}/.well-known/openid-configuration`;

/** The audience every token in this flow is minted for. */
export const RESOURCE = "https://api.openai.com/v1";

/** Identity, plus the three that make plan usage possible. */
export const SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "resource.invoke",
  "chatgpt.tokens.use.direct",
].join(" ");

/**
 * Without this one in the *granted* scopes there is no plan usage, whatever
 * else came back. A valid ID token on its own does not authorize inference.
 */
export const PLAN_SCOPE = "chatgpt.tokens.use.direct";

/** The stand-in client id that registers a real one on first sign-in. */
export const DYNAMIC_CLIENT = "dynamic_agent_client";

/** Shown in the consent screen on first registration. Metadata, not identity. */
const APP_NAME = "Valegard";

/** Fixed path, because only the port of a loopback callback may vary. */
export const CALLBACK_PATH = "/api/chatgpt/callback";

/** Where the chat lives, and where every leg of the flow comes back to. */
export const CHAT_PATH = "/chat";

/** Holds one sign-in attempt's state, nonce and PKCE verifier. */
export const PENDING_COOKIE = "valegard_chatgpt_pending";

export const configuredClientId = () =>
  process.env.VALEGARD_CHATGPT_CLIENT_ID?.trim() || null;

/**
 * Our callback, as the request arrived — the same construction the OAuth
 * server next door uses for its issuer, and for the same reason: behind a
 * proxy the forwarded headers are the only honest account of the origin
 * the browser is actually on.
 */
export function callbackUri(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}${CALLBACK_PATH}`;
}

/**
 * Why the given callback cannot be used, or null. Only checked for the
 * open-source client: OpenAI documents one callback shape for it, an HTTP
 * loopback on 127.0.0.1 — not `localhost`, which is a different host as
 * far as both the flow and the browser's cookies are concerned. A
 * registered client has whatever callbacks were registered with it, which
 * is not ours to second-guess.
 */
export function callbackProblem(uri: string, clientId: string): string | null {
  if (clientId !== DYNAMIC_CLIENT) return null;

  const url = new URL(uri);
  if (url.hostname === "127.0.0.1") return null;

  return (
    `Sign in with ChatGPT is open at http://127.0.0.1:${url.port || "3000"}` +
    `${CALLBACK_PATH}, not at ${url.origin}. Without a registered client id ` +
    `OpenAI only accepts an HTTP loopback callback on 127.0.0.1, so open the ` +
    `site at http://127.0.0.1:${url.port || "3000"} and sign in there.`
  );
}

// ---------------------------------------------------------------------------
// PKCE and the one-time values
// ---------------------------------------------------------------------------

const base64url = (buffer: Buffer) => buffer.toString("base64url");

export const randomValue = () => base64url(randomBytes(32));

export const challengeFor = (verifier: string) =>
  base64url(createHash("sha256").update(verifier).digest());

/**
 * A stable, opaque id for this host — a laptop, a container, one Vercel
 * project. OpenAI asks for one per host and explicitly not for anything
 * derived from a person: it is not a credential and carries no authority.
 * `urn:uuid:` is the simplest of the accepted shapes.
 */
export const newHostId = () => `urn:uuid:${randomUUID()}`;

// ---------------------------------------------------------------------------
// The authorize request
// ---------------------------------------------------------------------------

export type AuthorizeOptions = {
  clientId: string;
  hostId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  /** A previous ID token, to skip the account picker on a return visit. */
  idTokenHint?: string | null;
  loginHint?: string | null;
  /** Ask for the consent screen again, to turn plan usage on after a no. */
  reconsent?: boolean;
};

export function authorizeUrl(options: AuthorizeOptions): string {
  const url = new URL(AUTHORIZE_URL);
  const set = (key: string, value: string) =>
    url.searchParams.set(key, value);

  set("client_id", options.clientId);
  set("ext_agent_host_id", options.hostId);
  set("response_type", "code");
  set("redirect_uri", options.redirectUri);
  set("scope", SCOPES);
  set("resource", RESOURCE);
  set("state", options.state);
  set("nonce", options.nonce);
  set("code_challenge", options.codeChallenge);
  set("code_challenge_method", "S256");

  /* Only ever on the registration that mints a client id; sending it on a
     return visit is explicitly wrong. */
  if (options.clientId === DYNAMIC_CLIENT) set("agent_name_hint", APP_NAME);

  if (options.idTokenHint) set("id_token_hint", options.idTokenHint);
  if (options.loginHint) set("login_hint", options.loginHint);

  /*
   * Re-consent is how someone who declined plan usage turns it on, and the
   * docs name two spellings: force_reconsent once OpenAI has confirmed it
   * for an integration, prompt=consent until then. Sending the older one
   * is the safe default, and it must not go out on every sign-in.
   */
  if (options.reconsent) set("prompt", "consent");

  return url.toString();
}

// ---------------------------------------------------------------------------
// The token endpoint
// ---------------------------------------------------------------------------

export type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  token_type: string;
  expires_in: number;
  scope?: string;
  earliest_refresh_at?: number | string;
};

export class ChatGptAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "ChatGptAuthError";
  }
}

async function postToken(form: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });

  const text = await response.text();
  let body: Record<string, unknown> | null = null;
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const code = String(body?.error ?? `http_${response.status}`);
    const description = String(
      body?.error_description ?? body?.detail ?? response.statusText,
    );
    throw new ChatGptAuthError(code, description, response.status);
  }

  if (!body?.access_token)
    throw new ChatGptAuthError(
      "invalid_response",
      "The token endpoint returned no access token.",
      502,
    );

  return body as unknown as TokenResponse;
}

/** Trades the one-time code for tokens. No client secret takes part. */
export const exchangeCode = (args: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}) =>
  postToken({
    grant_type: "authorization_code",
    client_id: args.clientId,
    code: args.code,
    code_verifier: args.codeVerifier,
    /* Byte-for-byte what the authorize request carried, port included. */
    redirect_uri: args.redirectUri,
    resource: RESOURCE,
  });

/**
 * Refresh tokens rotate: every success replaces the one you sent, so the
 * reply has to be stored whole or the next refresh fails. `scope` is left
 * out on purpose — sending it would narrow the grant.
 */
export const refreshTokens = (args: {
  clientId: string;
  refreshToken: string;
}) =>
  postToken({
    grant_type: "refresh_token",
    client_id: args.clientId,
    refresh_token: args.refreshToken,
    resource: RESOURCE,
  });

/** Codes that mean the refresh token is spent and only a new sign-in helps. */
const DEAD_REFRESH = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);

export const refreshIsDead = (code: string) => DEAD_REFRESH.has(code);

/**
 * Hands the refresh token back to OpenAI on sign-out. An already-dead token
 * answers 200 as well, so there is nothing to distinguish and nothing to do
 * but clear our copy afterwards.
 */
export async function revokeRefreshToken(args: {
  clientId: string;
  refreshToken: string;
}): Promise<boolean> {
  let endpoint: string | null = null;
  try {
    const discovery = await fetch(DISCOVERY_URL, { cache: "no-store" });
    if (discovery.ok) {
      const doc = (await discovery.json()) as { revocation_endpoint?: string };
      endpoint = doc.revocation_endpoint ?? null;
    }
  } catch {
    endpoint = null;
  }
  if (!endpoint) return false;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: args.refreshToken,
        token_type_hint: "refresh_token",
        client_id: args.clientId,
      }).toString(),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// The ID token
// ---------------------------------------------------------------------------

type Jwk = CryptoJwk & { kid?: string; alg?: string };

let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;

async function jwks(force = false): Promise<Jwk[]> {
  const fresh = jwksCache && Date.now() - jwksCache.fetchedAt < 60 * 60 * 1000;
  if (fresh && !force) return jwksCache!.keys;

  const discovery = await fetch(DISCOVERY_URL, { cache: "no-store" });
  if (!discovery.ok)
    throw new ChatGptAuthError(
      "discovery_failed",
      "Could not read OpenAI's OpenID configuration.",
      502,
    );
  const { jwks_uri: uri } = (await discovery.json()) as { jwks_uri?: string };
  if (!uri)
    throw new ChatGptAuthError(
      "discovery_failed",
      "OpenAI's OpenID configuration named no JWKS.",
      502,
    );

  const response = await fetch(uri, { cache: "no-store" });
  if (!response.ok)
    throw new ChatGptAuthError(
      "jwks_failed",
      "Could not read OpenAI's signing keys.",
      502,
    );

  const { keys } = (await response.json()) as { keys?: Jwk[] };
  jwksCache = { keys: keys ?? [], fetchedAt: Date.now() };
  return jwksCache.keys;
}

export type IdClaims = {
  iss: string;
  aud: string | string[];
  sub: string;
  exp: number;
  nonce?: string;
  email?: string;
};

const decodeSegment = (segment: string) =>
  JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));

/**
 * Checks the signature against OpenAI's published keys, then the four
 * things that make the token ours: who signed it, who it was for, that it
 * has not expired, and that it answers the nonce we sent a moment ago.
 *
 * Done with node:crypto rather than a JWT library, because importing a JWK
 * and verifying one signature is the whole of it and this project keeps a
 * short dependency list.
 */
export async function verifyIdToken(
  idToken: string,
  expect: { clientId: string; nonce: string },
): Promise<IdClaims> {
  const parts = idToken.split(".");
  if (parts.length !== 3)
    throw new ChatGptAuthError("invalid_id_token", "Malformed ID token.");

  const [headerPart, payloadPart, signaturePart] = parts;

  let header: { alg?: string; kid?: string };
  let claims: IdClaims;
  try {
    header = decodeSegment(headerPart);
    claims = decodeSegment(payloadPart);
  } catch {
    throw new ChatGptAuthError("invalid_id_token", "Unreadable ID token.");
  }

  const algorithm =
    header.alg === "RS256"
      ? { hash: "RSA-SHA256", options: {} }
      : header.alg === "ES256"
        ? { hash: "SHA256", options: { dsaEncoding: "ieee-p1363" as const } }
        : null;

  if (!algorithm)
    throw new ChatGptAuthError(
      "invalid_id_token",
      `Unsupported ID token algorithm ${header.alg ?? "(none)"}.`,
    );

  const pick = (keys: Jwk[]) =>
    keys.find((key) => !header.kid || key.kid === header.kid);

  let key = pick(await jwks());
  /* A rotated key is the ordinary reason for a miss, so look once more. */
  if (!key) key = pick(await jwks(true));
  if (!key)
    throw new ChatGptAuthError(
      "invalid_id_token",
      "No OpenAI signing key matches this ID token.",
    );

  const publicKey = createPublicKey({ key, format: "jwk" });
  const signed = Buffer.from(`${headerPart}.${payloadPart}`);
  const signature = Buffer.from(signaturePart, "base64url");

  const ok = verifySignature(
    algorithm.hash,
    signed,
    { key: publicKey, ...algorithm.options },
    signature,
  );
  if (!ok)
    throw new ChatGptAuthError(
      "invalid_id_token",
      "The ID token's signature does not check out.",
    );

  if (claims.iss !== AUTH_ORIGIN)
    throw new ChatGptAuthError("invalid_id_token", "Wrong ID token issuer.");

  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(expect.clientId))
    throw new ChatGptAuthError(
      "invalid_id_token",
      "This ID token was issued for another client.",
    );

  if (!claims.exp || claims.exp * 1000 <= Date.now())
    throw new ChatGptAuthError("invalid_id_token", "The ID token has expired.");

  if (claims.nonce !== expect.nonce)
    throw new ChatGptAuthError(
      "invalid_id_token",
      "The ID token answers a different sign-in attempt.",
    );

  if (!claims.sub)
    throw new ChatGptAuthError("invalid_id_token", "The ID token names no subject.");

  return claims;
}
