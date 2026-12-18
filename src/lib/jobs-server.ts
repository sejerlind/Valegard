import { FALLBACK_JOBS } from "@/data/fallback-jobs";
import { createClient } from "@/lib/supabase/server";
import { isOnBoard, type Job, type JobsResult } from "@/lib/jobs";
import { CHARACTER_SELECT, type Character } from "@/lib/characters";

/*
 * Server-only half of the job data layer. It lives apart from jobs.ts
 * because that module is imported by client components for its types and
 * formatters, and next/headers cannot be pulled into a client bundle.
 */

const SELECT =
  "id, code, title, job_type, client, destination, threat, reward, duration, summary, objectives, notice, status, sort_order, is_visible, party_min, party_max, ring, job_signups(user_id)";

/**
 * Loads the job board as the signed-in reader. The table is readable only
 * by an account, so this uses the session client rather than the public
 * one; an anonymous caller would simply see nothing.
 *
 * Falls back to the bundled seed jobs whenever Supabase is unreachable,
 * unconfigured, or the table has not been created yet.
 */
export async function getJobs(): Promise<JobsResult> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return {
      jobs: FALLBACK_JOBS.filter(isOnBoard),
      source: "fallback",
      message:
        "Supabase is not configured — showing the bundled example postings.",
    };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("jobs")
    .select(SELECT)
    // Belt and braces: the RLS policy already hides these rows.
    .eq("is_visible", true)
    // Completed jobs are never fetched, let alone rendered.
    .neq("status", "completed")
    .order("sort_order", { ascending: true })
    .order("code", { ascending: true });

  if (error) {
    return {
      jobs: FALLBACK_JOBS.filter(isOnBoard),
      source: "fallback",
      message: `Could not reach the jobs table (${error.message}) — showing the bundled example postings.`,
    };
  }

  if (!data || data.length === 0) {
    return {
      jobs: FALLBACK_JOBS.filter(isOnBoard),
      source: "fallback",
      message:
        "No postings came back — showing the bundled example postings. Either the table is empty, or this account cannot read it.",
    };
  }

  return {
    jobs: (data.map((row) => ({
      ...row,
      objectives: row.objectives ?? [],
    })) as Job[]).filter(isOnBoard),
    source: "supabase",
  };
}

/** The postings this reader has signed up for. Empty when signed out. */
export async function getJoinedJobs(): Promise<Job[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  /* Filters on the joined table, so only postings this reader is on. */
  const { data, error } = await supabase
    .from("jobs")
    .select(SELECT)
    .eq("job_signups.user_id", user.id)
    .not("job_signups", "is", null)
    .order("sort_order", { ascending: true });

  if (error || !data) return [];
  return (data as unknown as Job[])
    .filter(isOnBoard)
    .filter((job) => job.job_signups?.length);
}

/** The signed-in reader's own character, if they have made one. */
export async function getMyCharacter(): Promise<Character | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("characters")
    .select(CHARACTER_SELECT)
    .eq("user_id", user.id)
    .maybeSingle();

  return (data as Character | null) ?? null;
}

/**
 * Display names for everyone signed up to these postings, so a party can
 * be listed by character rather than by account. Accounts without a
 * character fall back to the part of their address before the @.
 */
export async function getPartyNames(
  jobs: Job[],
): Promise<Record<string, string>> {
  const ids = [
    ...new Set(jobs.flatMap((job) => job.job_signups?.map((s) => s.user_id) ?? [])),
  ];
  if (ids.length === 0) return {};

  const supabase = await createClient();
  const { data } = await supabase
    .from("characters")
    .select(CHARACTER_SELECT)
    .in("user_id", ids);

  const names: Record<string, string> = {};
  for (const character of (data ?? []) as Character[]) {
    if (character.name?.trim()) names[character.user_id] = character.name.trim();
  }
  return names;
}
