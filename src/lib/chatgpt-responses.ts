import { RESOURCE } from "@/lib/chatgpt";
import type { FunctionTool } from "@/lib/board-tools";

/*
 * Inference on the signed-in person's ChatGPT plan.
 *
 * Narrow on purpose. OpenAI's preview rules for this route forbid most of
 * the Responses API's surface — no stored conversations, no
 * previous_response_id, no temperature, no tool hosting — so the request
 * this file builds is close to the smallest one that works, and the whole
 * conversation is resent each turn because there is nowhere to keep it.
 *
 * The other rule worth knowing: a stream that ends without a
 * `response.completed` event has failed, even if text arrived. Half an
 * answer is not an answer, and this says so rather than letting a truncated
 * reply look finished.
 */

export const MODELS_URL = `${RESOURCE}/models`;
export const RESPONSES_URL = `${RESOURCE}/responses`;

export type ChatGptModel = { slug: string; displayName: string };

/**
 * The models this account may use. `visibility` is how the list marks what
 * belongs in a picker; anything else is reachable but not meant to be
 * offered, so it is dropped.
 */
export async function listModels(accessToken: string): Promise<ChatGptModel[]> {
  const response = await fetch(MODELS_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!response.ok) return [];

  /* `models` is the shape this route answers with; `data` is the platform
     API's, accepted because the two are easy to confuse and cheap to allow. */
  type Row = {
    slug?: string;
    id?: string;
    display_name?: string;
    visibility?: string;
  };

  const body = (await response.json().catch(() => null)) as {
    models?: Row[];
    data?: Row[];
  } | null;

  const rows: Row[] = body?.models ?? body?.data ?? [];

  return rows
    .filter((row) => !("visibility" in row) || row.visibility === "list")
    .map((row) => ({
      slug: String(row.slug ?? row.id ?? ""),
      displayName: String(row.display_name ?? row.slug ?? row.id ?? ""),
    }))
    .filter((model) => model.slug !== "");
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

/** One function call the model asked for, complete and ready to run. */
export type ToolCall = { callId: string; name: string; arguments: string };

/** What reading one response stream produces. */
export type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "tool_call"; call: ToolCall }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

/** What the chat route emits to the browser, one JSON object per SSE event. */
export type ChatEvent =
  | { type: "delta"; text: string }
  /* Named so the page can say what it is doing instead of sitting blank
     while a database round trip happens. */
  | { type: "tool"; name: string }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

/*
 * The failures worth saying something specific about. Everything else gets
 * its code through unchanged, because OpenAI's guidance is to preserve the
 * code rather than flatten it into a generic message.
 */
const MESSAGES: Record<string, string> = {
  subscription_sharing_user_not_eligible:
    "This ChatGPT account cannot share its plan with other apps. Signing in " +
    "again will not change that.",
  subscription_sharing_usage_limit_exceeded:
    "This ChatGPT account has hit its usage limit. On Plus, the five-hour " +
    "limit is shared with every other app, ChatGPT itself included. See " +
    "chatgpt.com/settings/usage.",
  subscription_sharing_usage_unavailable:
    "ChatGPT could not check this account's usage just now. Try again in a " +
    "moment.",
  subscription_sharing_user_unavailable:
    "ChatGPT could not reach this account's details just now. Try again in a " +
    "moment.",
  subscription_sharing_invalid_user:
    "ChatGPT did not accept this sign-in. Sign in again.",
  subscription_sharing_unsupported_capability:
    "This request asked for something the shared-plan route does not allow.",
  subscription_sharing_route_not_supported:
    "The shared-plan route does not serve this endpoint.",
  chatpass_v2_scope_not_authorized:
    "This app's ChatGPT client is not authorized for plan usage.",
  chatpass_v2_invalid_authorization_context:
    "This app's ChatGPT client is not configured for plan usage.",
};

export const explain = (code: string, fallback: string) =>
  MESSAGES[code] ?? fallback;

/**
 * Opens the stream. Returns the raw response so the caller can relay it;
 * admission failures (401, 403, 503) arrive here, before any event.
 */
export async function openResponseStream(args: {
  accessToken: string;
  model: string;
  instructions: string;
  /* The whole conversation, function calls and their results included.
     There is nowhere else for it to live: `store` is false by requirement
     and `previous_response_id` is not accepted on this route. */
  input: unknown[];
  tools?: FunctionTool[];
  signal?: AbortSignal;
}): Promise<Response> {
  return fetch(RESPONSES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.accessToken}`,
      "Content-Type": "application/json",
    },
    signal: args.signal,
    body: JSON.stringify({
      model: args.model,
      /* A system *message* item is rejected on this route; the persona has
         to travel as `instructions`. */
      instructions: args.instructions,
      input: args.input,
      ...(args.tools?.length ? { tools: args.tools } : {}),
      store: false,
      stream: true,
    }),
  });
}

/** The conversation so far, as input items. */
export const turnsToInput = (turns: ChatTurn[]): unknown[] =>
  turns.map((turn) => ({ role: turn.role, content: turn.content }));

/**
 * Reads OpenAI's SSE and yields our own smaller events. The last thing it
 * yields is always a `done` or an `error`, including when the connection
 * simply stops: a stream without `response.completed` is a failure.
 */
export async function* readResponseStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  const parse = (payload: string): StreamEvent | null => {
    if (payload === "[DONE]") return null;

    let event: {
      type?: string;
      delta?: string;
      item?: {
        type?: string;
        call_id?: string;
        name?: string;
        arguments?: string;
      };
      response?: { error?: { code?: string; message?: string } };
      error?: { code?: string; message?: string };
      message?: string;
      code?: string;
    };
    try {
      event = JSON.parse(payload);
    } catch {
      return null;
    }

    switch (event.type) {
      case "response.output_text.delta":
        return typeof event.delta === "string" && event.delta !== ""
          ? { type: "delta", text: event.delta }
          : null;

      /*
       * Taken whole from output_item.done rather than accumulated from
       * the argument deltas: the complete item arrives here anyway, and
       * half-built JSON is not worth the bookkeeping.
       */
      case "response.output_item.done":
        if (
          event.item?.type === "function_call" &&
          event.item.call_id &&
          event.item.name
        )
          return {
            type: "tool_call",
            call: {
              callId: event.item.call_id,
              name: event.item.name,
              arguments: event.item.arguments ?? "{}",
            },
          };
        return null;

      case "response.completed":
        completed = true;
        return { type: "done" };

      case "response.failed":
      case "response.incomplete": {
        const failure = event.response?.error ?? event.error ?? {};
        const code = failure.code ?? "response_failed";
        return {
          type: "error",
          code,
          message: explain(code, failure.message ?? "ChatGPT stopped early."),
        };
      }

      case "error": {
        const code = event.error?.code ?? event.code ?? "stream_error";
        return {
          type: "error",
          code,
          message: explain(
            code,
            event.error?.message ?? event.message ?? "ChatGPT reported an error.",
          ),
        };
      }

      default:
        return null;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder
        .decode(value, { stream: true })
        /* CRLF frames would hide every blank-line boundary below. */
        .replace(/\r\n/g, "\n");

      /* SSE frames are separated by a blank line; a frame may carry several
         data: lines, which concatenate. */
      let split = buffer.indexOf("\n\n");
      while (split !== -1) {
        const frame = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);

        const payload = frame
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("");

        if (payload) {
          const event = parse(payload);
          if (event) {
            yield event;
            /* delta and tool_call are both mid-stream; only done and
               error end it. */
            if (event.type === "done" || event.type === "error") return;
          }
        }

        split = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!completed)
    yield {
      type: "error",
      code: "stream_incomplete",
      message:
        "ChatGPT's answer stopped before it finished. Nothing above it is " +
        "reliable; ask again.",
    };
}
