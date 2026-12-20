import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChatGptConnect } from "@/components/ChatGptConnect";
import { ChatSession } from "@/components/ChatSession";
import { statusFor } from "@/lib/chatgpt-store";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "The Archive",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The Archive: a chat that runs on the reader's own ChatGPT plan.
 *
 * Nobody's plan is charged for anybody else, which is the point of signing
 * in with ChatGPT rather than putting one API key in the environment — the
 * site holds no key, spends nothing, and a player who has not connected an
 * account simply has no chat.
 *
 * Two layouts, and the difference matters. Before connecting, this is an
 * ordinary page that explains itself and can be as tall as it likes. Once
 * connected it becomes a chat: bounded to the viewport, with the message
 * list the only thing that scrolls, so the composer and the site header
 * stay where they were put however long the conversation runs.
 */
export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string }>;
}) {
  const user = await getUser();
  if (!user) redirect("/login?next=/chat");

  const [status, params] = await Promise.all([
    statusFor(user.id),
    searchParams,
  ]);

  const ready = status.connected && status.planUsage && !status.unavailable;

  if (ready)
    return (
      <div className="chat-page mx-auto w-full max-w-4xl px-6">
        {params.error && (
          <p role="alert" className="chat-alert mt-4">
            {params.error}
          </p>
        )}
        <ChatSession email={status.email} />
      </div>
    );

  return (
    <div className="mx-auto flex max-w-4xl flex-col px-6 py-14">
      <p className="display-caps text-[0.6rem] text-[#9a8a6a]">Valegard</p>
      <h1 className="mt-3 font-display text-3xl tracking-[0.1em] text-[#e9d4a6]">
        The Archive
      </h1>
      <p className="mt-4 max-w-2xl font-serif text-[#b4a382]">
        A reader for the city&rsquo;s records, answering on your own ChatGPT
        plan. It knows the player handout, the map and the live job board,
        and nothing else; anything past them is the DM&rsquo;s to settle.
      </p>

      {params.error && (
        <p role="alert" className="chat-alert mt-8">
          {params.error}
        </p>
      )}

      {status.unavailable ? (
        <p className="chat-note mt-8 max-w-2xl">{status.unavailable}</p>
      ) : !status.connected ? (
        <div className="mt-10 flex flex-col items-start gap-4">
          <p className="chat-note max-w-2xl">
            Connect a ChatGPT account to use it. Valegard holds no API key
            and pays for nothing: every answer is billed to the plan of
            whoever asked, and the sign-in gives this site no access to your
            ChatGPT conversations.
          </p>
          <ChatGptConnect />
        </div>
      ) : (
        <div className="mt-10 flex flex-col items-start gap-4">
          <p className="chat-note max-w-2xl">
            {status.email ?? "That account"} is signed in, but did not allow
            this site to use its ChatGPT plan, so there is nothing to ask
            yet. Connect again and allow plan usage.
          </p>
          <ChatGptConnect reconsent label="Allow plan usage" />
        </div>
      )}
    </div>
  );
}
