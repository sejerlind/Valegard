import { NextResponse } from "next/server";
import {
  CHAT_PATH,
  ChatGptAuthError,
  DYNAMIC_CLIENT,
  PENDING_COOKIE,
  authorizeUrl,
  callbackProblem,
  callbackUri,
  challengeFor,
  configuredClientId,
  randomValue,
} from "@/lib/chatgpt";
import { hostId, readCredential } from "@/lib/chatgpt-store";
import { getUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Ten minutes is longer than anyone takes to sign in and short enough. */
const PENDING_TTL_SECONDS = 600;

/** Back to the chat page, carrying something to show. */
const back = (request: Request, error: string) => {
  const url = new URL(CHAT_PATH, new URL(request.url).origin);
  url.searchParams.set("error", error);
  return NextResponse.redirect(url, { status: 302 });
};

/**
 * Starts a ChatGPT sign-in for the person already signed in to Valegard.
 *
 * The one-time values travel in a cookie rather than a server-side table:
 * state, nonce and the PKCE verifier only have to survive one redirect and
 * only matter to the browser that began the attempt, which is exactly what
 * an httpOnly cookie scoped to this route is. The callback compares the
 * `state` it is given against the cookie's, so a code that arrives for an
 * attempt this browser never started is refused.
 */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) {
    const login = new URL("/login", new URL(request.url).origin);
    login.searchParams.set("next", CHAT_PATH);
    return NextResponse.redirect(login, { status: 302 });
  }

  const url = new URL(request.url);
  const reconsent = url.searchParams.get("reconsent") === "1";

  try {
    const existing = await readCredential(user.id);

    /*
     * Three ways to a client id, in order: one registered with OpenAI and
     * set in the environment, the one a previous sign-in on this host was
     * issued, or the placeholder that registers a fresh one.
     */
    const clientId =
      configuredClientId() ?? existing?.client_id ?? DYNAMIC_CLIENT;

    const redirectUri = callbackUri(request);
    const problem = callbackProblem(redirectUri, clientId);
    if (problem) return back(request, problem);

    const state = randomValue();
    const nonce = randomValue();
    const verifier = randomValue();

    const authorize = authorizeUrl({
      clientId,
      hostId: await hostId(),
      redirectUri,
      state,
      nonce,
      codeChallenge: challengeFor(verifier),
      /* Skips the account picker for someone coming back, and is left out
         deliberately after a sign-out so the picker returns. */
      idTokenHint: existing?.id_token || null,
      loginHint: existing?.email || null,
      reconsent,
    });

    const response = NextResponse.redirect(authorize, { status: 302 });

    response.cookies.set({
      name: PENDING_COOKIE,
      /* base64url, not raw JSON: a cookie value may not hold commas or
         quotes, and both survive the round trip only by accident. */
      value: Buffer.from(
        JSON.stringify({ state, nonce, verifier, clientId, redirectUri }),
      ).toString("base64url"),
      httpOnly: true,
      secure: url.protocol === "https:",
      /* Lax, not Strict: the callback is a top-level navigation arriving
         from auth.openai.com, and Strict would withhold the cookie from
         exactly the request that needs it. */
      sameSite: "lax",
      path: "/api/chatgpt",
      maxAge: PENDING_TTL_SECONDS,
    });

    return response;
  } catch (error) {
    if (error instanceof ChatGptAuthError) return back(request, error.message);
    throw error;
  }
}
