import { NextResponse } from "next/server";
import { ChatGptAuthError } from "@/lib/chatgpt";
import { hasPlanUsage, usableCredential } from "@/lib/chatgpt-store";
import { listModels } from "@/lib/chatgpt-responses";
import { getUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The models this person's ChatGPT account may use. Asked for on the page
 * rather than baked in, because the list belongs to the account and changes
 * with it — a model hard-coded here would be wrong for somebody.
 */
export async function GET() {
  const user = await getUser();
  if (!user)
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  try {
    const credential = await usableCredential(user.id);
    if (!credential)
      return NextResponse.json({ models: [] }, { status: 200 });
    if (!hasPlanUsage(credential))
      return NextResponse.json({ models: [] }, { status: 200 });

    return NextResponse.json(
      { models: await listModels(credential.access_token) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof ChatGptAuthError)
      return NextResponse.json(
        { error: error.message, code: error.code, models: [] },
        { status: error.status },
      );
    throw error;
  }
}
