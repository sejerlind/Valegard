"use client";

import { useState } from "react";

/*
 * The sign-in button, and the only place the words "Sign in with ChatGPT"
 * belong.
 *
 * Text only, on purpose. OpenAI asks for approved branding on this button
 * and publishes the mark at https://developers.openai.com/siwc/website;
 * drawing an approximation of somebody's logo is worse than leaving the
 * slot empty, so this ships the approved wording and no mark. Put the
 * official SVG in public/ and add it here when you have it.
 *
 * The other half of their guidance — comparable prominence to other sign-in
 * options — is satisfied by this being the only one on the page.
 */

export function ChatGptConnect({
  reconsent = false,
  label = "Continue with ChatGPT",
}: {
  /** Ask for the consent screen again, to turn plan usage on after a no. */
  reconsent?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  /* A link rather than a fetch: the flow is a redirect out to
     auth.openai.com and back, which a navigation does and XHR cannot. */
  return (
    <a
      href={reconsent ? "/api/chatgpt/start?reconsent=1" : "/api/chatgpt/start"}
      className="admin-button inline-block no-underline"
      onClick={() => setBusy(true)}
    >
      {busy ? "Opening ChatGPT…" : label}
    </a>
  );
}

/** Hands the refresh token back to OpenAI, then forgets it. */
export function ChatGptDisconnect({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        className="admin-button-quiet"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setNote(null);
          try {
            const response = await fetch("/api/chatgpt/session", {
              method: "DELETE",
            });
            const body = (await response.json().catch(() => null)) as {
              message?: string | null;
            } | null;
            /* Said out loud when revocation was not confirmed, because the
               grant may still be live at OpenAI's end. */
            if (body?.message) setNote(body.message);
            onDone();
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Disconnecting…" : "Disconnect ChatGPT"}
      </button>
      {note && (
        <p role="status" className="chat-note max-w-sm text-right">
          {note}
        </p>
      )}
    </div>
  );
}
