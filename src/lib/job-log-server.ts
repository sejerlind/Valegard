import { createClient } from "@/lib/supabase/server";
import {
  EMPTY_RECORD,
  LOG_SELECT,
  type JobLogEntry,
  type ServiceRecord,
} from "@/lib/job-log";

/*
 * Server-only half of the service record. Apart from job-log.ts because
 * that module is imported by client components, and next/headers cannot be
 * pulled into a client bundle.
 */

/** The signed-in delver's own record, with what each job paid them. */
export async function getMyRecord(): Promise<ServiceRecord> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return EMPTY_RECORD;

  const [log, payouts] = await Promise.all([
    supabase
      .from("job_log")
      .select(LOG_SELECT)
      .eq("user_id", user.id)
      .order("happened_at", { ascending: false }),
    /*
     * Only awards, never the negative rows: a node bought with a job's gold
     * is not a cost of that job. Row level security already limits these to
     * the reader's own ledger.
     */
    supabase
      .from("delver_ledger")
      .select("job_id, delta")
      .not("job_id", "is", null)
      .gt("delta", 0),
  ]);

  const paid: Record<string, number> = {};
  for (const row of (payouts.data ?? []) as {
    job_id: string;
    delta: number;
  }[]) {
    paid[row.job_id] = (paid[row.job_id] ?? 0) + row.delta;
  }

  return { entries: (log.data ?? []) as JobLogEntry[], paid };
}

/* ------------------------------------------------------------------ *
 * The DM's side
 * ------------------------------------------------------------------ */

/** One line of anybody's record, as the Workshop page lists it. */
export type AdminLogEntry = {
  id: string;
  user_id: string;
  delver: string;
  job_id: string | null;
  job_code: string;
  job_title: string;
  destination: string | null;
  outcome: string;
  note: string | null;
  /** Gold awarded against this posting, summed from the ledger. */
  paid: number;
  happened_at: string;
};

/** Every line, newest first, for the Workshop page. */
export async function getAdminJobLog(): Promise<AdminLogEntry[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_job_log");
  return (data ?? []) as AdminLogEntry[];
}
