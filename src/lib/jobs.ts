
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
  /** Who has signed up, as a list of account ids. */
  job_signups: { user_id: string }[];
};

/** How a posting's party stands against its recommended size. */
export function partyStanding(job: Job): {
  count: number;
  full: boolean;
  label: string;
} {
  const count = job.job_signups?.length ?? 0;
  const { party_min: min, party_max: max } = job;
  const full = max !== null && count >= max;

  const target =
    min !== null && max !== null
      ? min === max
        ? `${min}`
        : `${min}\u2013${max}`
      : min !== null
        ? `${min}+`
        : max !== null
          ? `up to ${max}`
          : null;

  return {
    count,
    full,
    label: target
      ? `${count} of ${target} signed up`
      : `${count} signed up`,
  };
}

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
