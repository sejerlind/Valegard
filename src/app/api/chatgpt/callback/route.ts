import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_ORIGIN,
  CHAT_PATH,
  ChatGptAuthError,
  DYNAMIC_CLIENT,
  PENDING_COOKIE,
  PLAN_SCOPE,
  configuredClientId,
  exchangeCode,
  verifyIdToken,
} from "@/lib/chatgpt";
import { credentialFrom, hostId, writeCredential } from "@/lib/chatgpt-store";
import { getUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Pending = {
  state: string;
  nonce: string;
  verifier: string;
  clientId: string;
  redirectUri: string;
};

/**
 * Where OpenAI sends the browser back. Everything here is a check before it
 * is a step: the `state` has to match the attempt this browser started, the
 * ID token has to be signed by OpenAI and answer our nonce, and the granted
 * scopes have to actually include plan usage — a sign-in without it is kept
 * (the person is who they say) but cannot run inference, and the page says
 * so rather than failing at the first message.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = url.origin;

  const finish = (params: Record<string, string>) => {
    const target = new URL(CHAT_PATH, origin);
    for (const [key, value] of Object.entries(params))
      target.searchParams.set(key, value);

    const response = NextResponse.redirect(target, { status: 302 });
    /* One attempt, one cookie, whatever the outcome. */
    response.cookies.set({
      name: PENDING_COOKIE,
      value: "",
      httpOnly: true,
      path: "/api/chatgpt",
      maxAge: 0,
    });
    return response;
  };

  const user = await getUser();
  if (!user) {
    const login = new URL("/login", origin);
    login.searchParams.set("next", CHAT_PATH);
    return NextResponse.redirect(login, { status: 302 });
  }

  let pending: Pending | null = null;
  const raw = request.cookies.get(PENDING_COOKIE)?.value;
  if (raw) {
    try {
      pending = JSON.parse(
        Buffer.from(raw, "base64url").toString("utf8"),
      ) as Pending;
    } catch {
      pending = null;
    }
  }

  if (!pending?.state)
    return finish({
      error:
        "That sign-in could not be matched to one started here. Try again.",
    });

  const returnedState = url.searchParams.get("state");
  if (returnedState !== pending.state)
    return finish({
      error: "That sign-in came back with the wrong state. Try again.",
    });

  /* Handled before the code, and `access_denied` in particular means the
     person said no — there is nothing to exchange. */
  const failure = url.searchParams.get("error");
  if (failure)
    return finish({
      error:
        failure === "access_denied"
          ? "The ChatGPT sign-in was declined."
          : `ChatGPT refused the sign-in: ${url.searchParams.get("error_description") ?? failure}.`,
    });

  const code = url.searchParams.get("code");
  if (!code)
    return finish({ error: "That sign-in came back without a code." });

  /*
   * A first-time registration hands back the real client id here. A return
   * visit may omit it, in which case the one we already hold stands — but
   * a *different* one is a mismatch and not something to accept quietly.
   */
  const returned = url.searchParams.get("client_id");
  let clientId = pending.clientId;
  if (returned && returned !== DYNAMIC_CLIENT) {
    if (clientId !== DYNAMIC_CLIENT && returned !== clientId)
      return finish({
        error: "That sign-in came back for a different ChatGPT client.",
      });
    clientId = returned;
  }

  if (clientId === DYNAMIC_CLIENT && !configuredClientId())
    return finish({
      error:
        "ChatGPT registered no client id for this app, so the sign-in did " +
        "not complete. Try again.",
    });

  try {
    const tokens = await exchangeCode({
      clientId,
      code,
      codeVerifier: pending.verifier,
      /* Identical to the authorize request's, which is why it was kept. */
      redirectUri: pending.redirectUri,
    });

    if (!tokens.id_token)
      return finish({
        error: "ChatGPT returned no ID token, so the account is unverified.",
      });

    const claims = await verifyIdToken(tokens.id_token, {
      clientId,
      nonce: pending.nonce,
    });

    const credential = credentialFrom({
      tokens,
      clientId,
      /* Read back from the store rather than carried through the redirect,
         so the record cannot disagree with the host it was signed in on. */
      hostId: await hostId(),
      subject: claims.sub,
      email: claims.email ?? null,
      issuer: AUTH_ORIGIN,
    });

    await writeCredential(user.id, credential);

    if (!credential.scopes.includes(PLAN_SCOPE))
      return finish({
        connected: "1",
        error:
          "Signed in, but this account did not grant plan usage, so there " +
          "is nothing to ask yet.",
      });

    return finish({ connected: "1" });
  } catch (error) {
    if (error instanceof ChatGptAuthError)
      return finish({
        error:
          error.code === "invalid_grant"
            ? "That sign-in code was already spent. Try again."
            : error.message,
      });
    throw error;
  }
}
