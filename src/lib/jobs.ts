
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
  /** The account that took this posting, if any. */
  claimed_by: string | null;
  claimed_at: string | null;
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
