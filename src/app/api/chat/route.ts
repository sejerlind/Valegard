import { NextResponse } from "next/server";
import { ChatGptAuthError, PLAN_SCOPE } from "@/lib/chatgpt";
import { chatInstructions } from "@/lib/chatgpt-instructions";
import { hasPlanUsage, usableCredential } from "@/lib/chatgpt-store";
import {
  type ChatEvent,
  type ChatTurn,
  type ToolCall,
  explain,
  openResponseStream,
  readResponseStream,
  turnsToInput,
} from "@/lib/chatgpt-responses";
import { callTool, functionTools, resultText } from "@/lib/board-tools";
import type { Access } from "@/lib/mcp-admin";
import { getAccessToken, getUser, isAdmin } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/*
 * One chat turn, answered on the signed-in person's own ChatGPT plan, with
 * the job board's tools in reach.
 *
 * Two credentials meet here and neither is shared. The ChatGPT token pays
 * for the thinking and never leaves this process; the person's Supabase
 * token does the reading and writing, so a tool call lands in the database
 * as *them* and row level security decides what it may touch. A player can
 * ask the model to post a job all day: the tool is not offered, and the
 * database would refuse it even if it were.
 *
 * The whole conversation comes up from the browser each turn, and every
 * tool call and result is appended to it here, because there is nowhere
 * else for it to live — `store` is false by requirement and
 * `previous_response_id` is not accepted on this route.
 */

/** Enough for a long session, short of a request nobody meant to send. */
const MAX_TURNS = 40;
const MAX_CHARS = 24_000;

/*
 * How many times the model may call tools and look again before it has to
 * answer. Four covers "list the board, then read the two that match";
 * beyond that it is looping, and a loop on someone's own plan costs them.
 */
const MAX_TOOL_ROUNDS = 4;

const sse = (event: ChatEvent) => `data: ${JSON.stringify(event)}\n\n`;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store",
  Connection: "keep-alive",
  /* Nginx and friends buffer SSE into uselessness without this. */
  "X-Accel-Buffering": "no",
};

const errorStream = (code: string, message: string) =>
  new Response(sse({ type: "error", code, message }), {
    status: 200,
    headers: SSE_HEADERS,
  });

export async function POST(request: Request) {
  const user = await getUser();
  if (!user)
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  let payload: { turns?: ChatTurn[]; model?: string };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Unreadable request." }, { status: 400 });
  }

  const turns = (payload.turns ?? []).filter(
    (turn): turn is ChatTurn =>
      (turn?.role === "user" || turn?.role === "assistant") &&
      typeof turn.content === "string" &&
      turn.content.trim() !== "",
  );

  if (turns.length === 0)
    return NextResponse.json({ error: "Nothing to ask." }, { status: 400 });
  if (turns.length > MAX_TURNS)
    return NextResponse.json(
      { error: "That conversation is too long. Start a new one." },
      { status: 413 },
    );
  if (turns.reduce((sum, turn) => sum + turn.content.length, 0) > MAX_CHARS)
    return NextResponse.json(
      { error: "That conversation is too long. Start a new one." },
      { status: 413 },
    );

  const model = payload.model?.trim();
  if (!model)
    return NextResponse.json({ error: "No model chosen." }, { status: 400 });

  // -- the two credentials --------------------------------------------------

  let accessToken: string;
  try {
    const credential = await usableCredential(user.id);
    if (!credential)
      return errorStream(
        "not_connected",
        "No ChatGPT account is connected. Sign in with ChatGPT first.",
      );
    if (!hasPlanUsage(credential))
      return errorStream(
        "plan_usage_not_granted",
        `This ChatGPT account has not granted ${PLAN_SCOPE}, so it cannot ` +
          "answer here. Reconnect and allow plan usage.",
      );
    accessToken = credential.access_token;
  } catch (error) {
    if (error instanceof ChatGptAuthError)
      return errorStream(error.code, error.message);
    throw error;
  }

  const [supabaseToken, admin] = await Promise.all([
    getAccessToken(),
    isAdmin(),
  ]);

  /*
   * The same `Access` the MCP endpoint builds, from the session this
   * browser already has rather than from a header. Without a Supabase
   * token there are no tools at all — the chat still answers, it just
   * cannot look anything up.
   */
  const access: (Access & { signedIn: true }) | null = supabaseToken
    ? {
        signedIn: true,
        email: user.email,
        token: supabaseToken,
        canPost: admin,
        reason: admin
          ? undefined
          : "This account is not in the admins table, so it can read the " +
            "board but not change it.",
      }
    : null;

  const tools = access ? functionTools(access.canPost) : [];
  /* The writing half of the persona only exists for someone who has the
     writing tools, so the model cannot offer what it has no way to do. */
  const instructions = chatInstructions(access?.canPost ?? false);

  // -- the conversation, which grows as tools are called --------------------

  const input: unknown[] = turnsToInput(turns);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) =>
        controller.enqueue(encoder.encode(sse(event)));

      try {
        for (let round = 0; ; round++) {
          /* The last round goes out without tools, which is what forces an
             answer in words instead of another lookup. */
          const offerTools = round < MAX_TOOL_ROUNDS;

          let upstream: Response;
          try {
            upstream = await openResponseStream({
              accessToken,
              model,
              instructions,
              input,
              tools: offerTools ? tools : [],
              /* Someone navigating away should stop the call, not leave it
                 running against their plan's usage. */
              signal: request.signal,
            });
          } catch {
            emit({
              type: "error",
              code: "network",
              message: "Could not reach ChatGPT. Try again in a moment.",
            });
            return;
          }

          if (!upstream.ok || !upstream.body) {
            emit(await admissionError(upstream));
            return;
          }

          const calls: ToolCall[] = [];
          let finished = false;

          for await (const event of readResponseStream(upstream.body)) {
            if (event.type === "delta") emit(event);
            else if (event.type === "tool_call") {
              calls.push(event.call);
              emit({ type: "tool", name: event.call.name });
            } else if (event.type === "error") {
              emit(event);
              return;
            } else {
              finished = true;
            }
          }

          /* Nothing to run: the model has answered. */
          if (calls.length === 0) {
            if (finished) emit({ type: "done" });
            return;
          }

          if (!access) {
            /* Should not happen — no tools were offered — but answering a
               call we cannot make would hang the conversation. */
            emit({
              type: "error",
              code: "no_board_access",
              message:
                "The model asked to use the board, but this session has no " +
                "Valegard token to use it with. Sign in again.",
            });
            return;
          }

          for (const call of calls) {
            let args: Record<string, unknown> = {};
            try {
              args = call.arguments ? JSON.parse(call.arguments) : {};
            } catch {
              /* Malformed arguments are the model's mistake to recover
                 from, so they go back as a result rather than an error. */
            }

            let output: string;
            try {
              output = resultText(await callTool(call.name, args, access));
            } catch (error) {
              output =
                error instanceof Error ? error.message : "The tool failed.";
            }

            input.push({
              type: "function_call",
              call_id: call.callId,
              name: call.name,
              arguments: call.arguments,
            });
            input.push({
              type: "function_call_output",
              call_id: call.callId,
              output,
            });
          }
        }
      } catch (error) {
        /* An abort is the person leaving, not a fault to report. */
        if ((error as Error)?.name !== "AbortError")
          emit({
            type: "error",
            code: "stream_broken",
            message: "The connection to ChatGPT broke mid-answer.",
          });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}

/**
 * A failure that arrives before any event: 401 for an identity or scope
 * ChatGPT would not accept, 403 for a policy block, 503 when the shared
 * route is not serving, 400 when something in the request is not allowed
 * here. The body may be a structured error or may be prose, so the code is
 * read where there is one and the status stands in where there is not.
 */
async function admissionError(upstream: Response): Promise<ChatEvent> {
  const text = await upstream.text().catch(() => "");
  let code = `http_${upstream.status}`;
  let message = "";
  let param = "";

  try {
    const body = JSON.parse(text) as {
      error?: { code?: string; message?: string; param?: string };
      detail?: string;
    };
    code = body.error?.code ?? code;
    message = body.error?.message ?? body.detail ?? "";
    param = body.error?.param ?? "";
  } catch {
    message = text.slice(0, 300);
  }

  const byStatus: Record<number, string> = {
    401: "ChatGPT did not accept this sign-in. Reconnect your account.",
    403: "ChatGPT refused this request for the connected account.",
    503: "ChatGPT's shared-plan route is unavailable just now. Try again in a moment.",
  };

  /*
   * Worth naming precisely. OpenAI does not document which tool shapes the
   * shared-plan route accepts, so if this is what refuses the board tools,
   * `param` is the only thing that says which field to change.
   */
  const detail =
    code === "subscription_sharing_unsupported_capability" && param
      ? ` The field it refused was \`${param}\`.`
      : "";

  return {
    type: "error",
    code,
    message:
      explain(code, message || byStatus[upstream.status] || "ChatGPT refused the request.") +
      detail,
  };
}
