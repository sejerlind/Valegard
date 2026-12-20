import { NextResponse } from "next/server";
import { configuredClientId, revokeRefreshToken } from "@/lib/chatgpt";
import { clearCredential, readCredential, statusFor } from "@/lib/chatgpt-store";
import { getUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** What the page knows about this person's ChatGPT connection. */
export async function GET() {
  const user = await getUser();
  if (!user)
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  return NextResponse.json(await statusFor(user.id), {
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Disconnects ChatGPT: hand the refresh token back first, then forget it.
 *
 * Doing it in that order matters. Clearing our copy of a token that is
 * still live would leave a grant nobody can see and nobody can withdraw, so
 * when revocation cannot be confirmed the answer says as much and points at
 * ChatGPT's own settings, rather than claiming a clean break.
 */
export async function DELETE() {
  const user = await getUser();
  if (!user)
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const credential = await readCredential(user.id);
  if (!credential) return NextResponse.json({ revoked: true });

  const revoked = credential.refresh_token
    ? await revokeRefreshToken({
        clientId: configuredClientId() ?? credential.client_id,
        refreshToken: credential.refresh_token,
      })
    : false;

  /* The client id and host id stay behind on purpose: OpenAI asks that a
     later sign-in to the same account reuse them, and neither is a
     credential. Only the tokens go. */
  await clearCredential(user.id);

  return NextResponse.json(
    {
      revoked,
      message: revoked
        ? null
        : "Disconnected here, but ChatGPT did not confirm the token was " +
          "revoked. You can remove this app under ChatGPT Settings → " +
          "Connected apps.",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
