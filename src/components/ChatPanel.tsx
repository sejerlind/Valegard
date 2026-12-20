"use client";

import { useEffect, useRef, useState } from "react";
import { Markdown } from "@/components/Markdown";

/*
 * The chat itself.
 *
 * Nothing here holds a credential or talks to OpenAI. It posts the whole
 * conversation to /api/chat and reads back a stream of small JSON events —
 * which is the arrangement OpenAI's rules for shared-plan usage require,
 * since the token has to stay in server-side storage, and is also the one
 * that lets the route translate their error codes into something a player
 * can act on.
 *
 * The conversation lives in this component and nowhere else. Reloading the
 * page starts a new one, because `store: false` is a requirement of the
 * flow and there is nothing on OpenAI's side to resume.
 */

type Turn = { role: "user" | "assistant"; content: string };

type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: string }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

/* What the tool names mean to somebody who is not reading the code. */
const TOOL_LABELS: Record<string, string> = {
  list_jobs: "Reading the board",
  get_job: "Reading a posting",
  list_rings: "Checking the rings",
  whoami: "Checking your access",
  create_job: "Writing a new posting",
  update_job: "Changing a posting",
  set_job_visibility: "Changing what players can see",
};

type Model = { slug: string; displayName: string };

export function ChatPanel({ email }: { email: string | null }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("");

  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);

  /* The model list belongs to the account, so it is asked for rather than
     assumed. A failure here is not fatal: the field falls back to a text
     box so somebody can still name a model by hand. */
  useEffect(() => {
    let cancelled = false;

    fetch("/api/chatgpt/models")
      .then((response) => response.json())
      .then((body: { models?: Model[] }) => {
        if (cancelled) return;
        const list = body.models ?? [];
        setModels(list);
        setModel((current) => current || list[0]?.slug || "");
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  /* Follow the answer down as it streams, and leave the reader alone if
     they have scrolled up to read something earlier. */
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const nearBottom =
      node.scrollHeight - node.scrollTop - node.clientHeight < 120;
    if (nearBottom) node.scrollTop = node.scrollHeight;
  }, [turns]);

  useEffect(() => () => abort.current?.abort(), []);

  async function send() {
    const question = draft.trim();
    if (!question || busy) return;

    if (!model) {
      setError("Choose a model first.");
      return;
    }

    const history: Turn[] = [...turns, { role: "user", content: question }];

    setTurns([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setError(null);
    setDoing(null);
    setBusy(true);

    const controller = new AbortController();
    abort.current = controller;

    /* Written into the last turn as the deltas arrive. Kept here rather
       than read back out of state, so a fast stream cannot interleave. */
    let answer = "";
    const write = (text: string) =>
      setTurns([...history, { role: "assistant", content: text }]);

    const fail = (message: string) => {
      setError(message);
      /* An empty assistant turn would read as a shrug. Drop it and leave
         the question standing, so it can be asked again. */
      setTurns(answer ? [...history, { role: "assistant", content: answer }] : history);
    };

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turns: history, model }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        fail(body?.error ?? "The chat service did not answer.");
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder
          .decode(value, { stream: true })
          /* CRLF frames would hide every blank-line boundary below. */
          .replace(/\r\n/g, "\n");

        let split = buffer.indexOf("\n\n");
        while (split !== -1) {
          const frame = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          split = buffer.indexOf("\n\n");

          const payload = frame
            .split("\n")
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart())
            .join("");
          if (!payload) continue;

          let event: ChatEvent;
          try {
            event = JSON.parse(payload) as ChatEvent;
          } catch {
            continue;
          }

          if (event.type === "delta") {
            setDoing(null);
            answer += event.text;
            write(answer);
          } else if (event.type === "tool") {
            setDoing(TOOL_LABELS[event.name] ?? "Checking the records");
          } else if (event.type === "error") {
            fail(event.message);
            return;
          }
        }
      }
    } catch (caught) {
      if ((caught as Error)?.name === "AbortError") return;
      fail("The connection dropped. Ask again.");
    } finally {
      setBusy(false);
      setDoing(null);
      abort.current = null;
      composer.current?.focus();
    }
  }

  return (
    /* min-h-0 so this can shrink inside .chat-page and let the message
       list below it do the scrolling. */
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <label htmlFor="chat-model" className="admin-label mb-0">
          Model
        </label>

        {models.length > 0 ? (
          <select
            id="chat-model"
            className="admin-input admin-input-md"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          >
            {models.map((entry) => (
              <option key={entry.slug} value={entry.slug}>
                {entry.displayName}
              </option>
            ))}
          </select>
        ) : (
          <input
            id="chat-model"
            className="admin-input admin-input-md"
            placeholder="model slug"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
        )}
      </div>

      <div ref={scroller} className="chat-scroll">
        {turns.length === 0 && (
          <p className="chat-note max-w-xl self-center text-center">
            Ask about Valegard, or about the rules. Answers come from{" "}
            {email ? <strong>{email}</strong> : "your"}&nbsp;ChatGPT plan, and
            they are not campaign canon — the DM settles anything the handout
            does not.
          </p>
        )}

        {turns.map((turn, index) => (
          <div
            key={index}
            className="chat-turn"
            data-role={turn.role}
            /* The streaming turn is announced once it settles, not on every
               delta, which would read the answer out character by character. */
            aria-live={
              turn.role === "assistant" && index === turns.length - 1 && !busy
                ? "polite"
                : undefined
            }
          >
            <span className="chat-speaker">
              {turn.role === "user" ? "You" : "The Archive"}
            </span>
            {/* The reader's own words stay literal — they typed them, and
                rendering them would be putting words in their mouth. */}
            {turn.role === "user" ? (
              turn.content
            ) : (
              <Markdown text={turn.content} />
            )}
            {busy && index === turns.length - 1 && turn.role === "assistant" && (
              <span className="chat-caret" aria-hidden="true">
                &nbsp;
              </span>
            )}
          </div>
        ))}
        {doing && (
          <p className="chat-tool" role="status">
            {doing}
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="chat-alert mb-3">
          {error}
        </p>
      )}

      <div className="chat-composer">
        <textarea
          ref={composer}
          className="chat-input"
          rows={2}
          placeholder="Ask the Archive…"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            /* Enter sends, Shift+Enter breaks the line. */
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
        />

        {busy ? (
          <button
            type="button"
            className="admin-button-quiet"
            onClick={() => abort.current?.abort()}
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            className="admin-button"
            disabled={draft.trim() === ""}
            onClick={() => void send()}
          >
            Ask
          </button>
        )}
      </div>

      {turns.length > 0 && (
        <button
          type="button"
          className="admin-button-quiet mt-3 self-start"
          disabled={busy}
          onClick={() => {
            setTurns([]);
            setError(null);
          }}
        >
          New conversation
        </button>
      )}
    </div>
  );
}
