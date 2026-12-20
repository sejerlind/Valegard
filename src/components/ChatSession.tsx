"use client";

import { useRouter } from "next/navigation";
import { ChatGptDisconnect } from "@/components/ChatGptConnect";
import { ChatPanel } from "@/components/ChatPanel";

/**
 * The connected state: a one-line head, then the chat filling what is left.
 *
 * The head is deliberately small. It is the only thing standing between the
 * site header and the conversation, and every line of it is a line the
 * messages do not get.
 *
 * A client component only because disconnecting has to send the page back
 * to the server to find out it is disconnected — the page itself reads the
 * credential store, which the browser cannot.
 */
export function ChatSession({ email }: { email: string | null }) {
  const router = useRouter();

  return (
    <>
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-[rgba(196,171,126,0.15)] py-4">
        <h1 className="font-display text-xl tracking-[0.1em] text-[#e9d4a6]">
          The Archive
        </h1>

        <div className="flex flex-wrap items-center gap-4">
          <p className="chat-note text-sm">
            Answering on{" "}
            <span className="text-[#e2cb9c]">{email ?? "a ChatGPT account"}</span>
          </p>
          <ChatGptDisconnect onDone={() => router.refresh()} />
        </div>
      </header>

      <ChatPanel email={email} />
    </>
  );
}
