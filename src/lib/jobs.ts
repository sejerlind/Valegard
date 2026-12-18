import { createClient } from "@/lib/supabase/server";
import { FALLBACK_JOBS } from "@/data/fallback-jobs";

export const JOB_STATUSES = ["open", "claimed", "completed", "expired"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const THREAT_LEVELS = [
  "Unknown",
  "Low",
  "Moderate",
  "High",
  "Extreme",
] as const;
export type ThreatLevel = (typeof THREAT_LEVELS)[number];

export type Job = {
  id: string;
  code: string;
  title: string;
  job_type: string;
  client: string;
  destination: string;
  threat: ThreatLevel;
  reward: string;
  duration: string;
  summary: string | null;
  objectives: string[];
  notice: string | null;
  status: JobStatus;
  sort_order: number;
  /** DM switch: false keeps a drafted posting off the board. */
  is_visible: boolean;
  /** Recommended number of Delvers. Either end may be null. */
  party_min: number | null;
  party_max: number | null;
  /** Distance band beyond the Barrier, 1 (nearest) to 5. */
  ring: number | null;
};

export type JobsResult = {
  jobs: Job[];
  source: "supabase" | "fallback";
  message?: string;
};

/**
 * A finished job comes off the board. The DM marks it `completed` rather than
 * deleting it, so the row survives as a record without being rendered.
 */
export function isOnBoard(job: Job): boolean {
  return job.status !== "completed";
}

/**
 * Renders the recommended party size for a tag: "4 Delvers", "3–5 Delvers",
 * "3+ Delvers" or "Up to 5 Delvers". Null when the DM set neither end.
 */
export function formatPartySize(
  job: Pick<Job, "party_min" | "party_max">,
): string | null {
  const { party_min: min, party_max: max } = job;
  const delvers = (n: number) => (n === 1 ? "Delver" : "Delvers");

  if (min !== null && max !== null) {
    return min === max
      ? `${min} ${delvers(min)}`
      : `${min}–${max} ${delvers(max)}`;
  }
  if (min !== null) return `${min}+ ${delvers(min)}`;
  if (max !== null) return `Up to ${max} ${delvers(max)}`;
  return null;
}

const SELECT =
  "id, code, title, job_type, client, destination, threat, reward, duration, summary, objectives, notice, status, sort_order, is_visible, party_min, party_max, ring";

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
