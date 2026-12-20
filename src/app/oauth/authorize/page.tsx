import type { Metadata } from "next";
import { AuthorizeForm } from "@/components/oauth/AuthorizeForm";
import { serviceRpc } from "@/lib/oauth";

export const metadata: Metadata = {
  title: "Authorise",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function Refused({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="font-display text-2xl tracking-[0.08em] text-[#e9d4a6]">
        {title}
      </h1>
      <p className="mt-4 font-serif text-[#b4a382]">{detail}</p>
      <p className="mt-6 font-serif text-sm text-[#7d6a4d]">
        Nothing was shared. You can close this window.
      </p>
    </div>
  );
}

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const params = await searchParams;

  const clientId = one(params.client_id);
  const redirectUri = one(params.redirect_uri);
  const responseType = one(params.response_type);
  const challenge = one(params.code_challenge);
  const challengeMethod = one(params.code_challenge_method);
  const state = one(params.state) ?? "";

  if (!clientId || !redirectUri)
    return (
      <Refused
        title="Incomplete request"
        detail="The application did not say who it is or where to send you back."
      />
    );

  if (responseType !== "code")
    return (
      <Refused
        title="Unsupported request"
        detail="Only the authorization code flow is supported."
      />
    );

  if (!challenge || challengeMethod !== "S256")
    return (
      <Refused
        title="Unsupported request"
        detail="This server requires PKCE with S256."
      />
    );

  /*
   * The redirect must be one the client registered, checked before anything
   * else is shown. Sending a code to an unregistered address is how an
   * authorization server leaks one.
   */
  let registered: string[] | null = null;
  try {
    registered = await serviceRpc<string[] | null>("oauth_client_redirects", {
      p_client_id: clientId,
    });
  } catch {
    registered = null;
  }

  if (!registered)
    return (
      <Refused
        title="Unknown application"
        detail="That client is not registered with this server."
      />
    );

  if (!registered.includes(redirectUri))
    return (
      <Refused
        title="Address not recognised"
        detail="The application asked to be sent back to an address it has not registered."
      />
    );

  return (
    <div className="mx-auto flex max-w-md flex-col px-6 py-20">
      <p className="display-caps text-center text-[0.6rem] text-[#9a8a6a]">
        Delvers&rsquo; Workshop
      </p>
      <h1 className="mt-3 text-center font-display text-3xl tracking-[0.1em] text-[#e9d4a6]">
        Authorise
      </h1>
      <p className="mt-4 text-center font-serif text-[#b4a382]">
        An assistant is asking to read the job board and, if your account
        allows it, post to it as you.
      </p>

      <AuthorizeForm
        clientId={clientId}
        redirectUri={redirectUri}
        codeChallenge={challenge}
        state={state}
      />

      <p className="mt-8 text-center font-serif text-sm text-[#7d6a4d]">
        Signing in here grants only this application. Revoke it by removing
        your row from the admins table, or by changing your password.
      </p>
    </div>
  );
}
