/*
 * A delver's service record: the jobs they were actually on, how each one
 * went for them, and what it paid. Types and pure helpers only, so client
 * components can import it.
 *
 * See supabase/migrations/2026-12-20_job_log.sql. A line is written when
 * the DM marks a posting completed, and the posting's details are copied
 * onto it so the line survives the posting being deleted.
 */

export const OUTCOMES = ["returned", "failed", "died", "withdrew"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export type JobLogEntry = {
  id: string;
  /** The posting, while it exists. Null once the DM has deleted it. */
  job_id: string | null;
  job_code: string;
  job_title: string;
  destination: string | null;
  ring: number | null;
  threat: string | null;
  outcome: Outcome;
  note: string | null;
  happened_at: string;
};

export const LOG_SELECT =
  "id, job_id, job_code, job_title, destination, ring, threat, outcome, note, happened_at";

/** How each outcome reads on a line, and in the DM's dropdown. */
export const OUTCOME_LABELS: Record<Outcome, string> = {
  returned: "Returned",
  failed: "Failed",
  died: "Died",
  withdrew: "Withdrew",
};

/**
 * A delver's record, with what each job paid them. The gold is summed from
 * the ledger rows that name the posting, so it is whatever the DM actually
 * awarded rather than the reward printed on the tag.
 */
export type ServiceRecord = {
  entries: JobLogEntry[];
  /** Posting id to gold awarded for it. */
  paid: Record<string, number>;
};

export const EMPTY_RECORD: ServiceRecord = { entries: [], paid: {} };

/**
 * What one line of a record earned, or null when nothing was. Zero counts
 * as nothing: a job that paid no gold says so by leaving the figure off,
 * rather than printing "0 gp" beside it.
 */
export function paidFor(
  entry: JobLogEntry,
  record: ServiceRecord,
): number | null {
  if (!entry.job_id) return null;
  return record.paid[entry.job_id] || null;
}

/** "Six jobs · five returned, one failed" — the headline over a record. */
export function summarise(entries: JobLogEntry[]): string {
  if (entries.length === 0) return "No jobs on the record yet";

  const counts = new Map<Outcome, number>();
  for (const entry of entries) {
    counts.set(entry.outcome, (counts.get(entry.outcome) ?? 0) + 1);
  }

  const parts = OUTCOMES.filter((outcome) => counts.has(outcome)).map(
    (outcome) => `${counts.get(outcome)} ${OUTCOME_LABELS[outcome].toLowerCase()}`,
  );

  const jobs = entries.length === 1 ? "1 job" : `${entries.length} jobs`;
  return `${jobs} · ${parts.join(", ")}`;
}

/** "19 Dec 2026" — a record line is read long after the fact. */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
