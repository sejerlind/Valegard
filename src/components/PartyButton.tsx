"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { partyStanding, type Job } from "@/lib/jobs";

/**
 * Signing up goes through a database function, not a table update:
 * players may put themselves on a posting, but must not be able to
 * rewrite the reward or sign anybody else up. See
 * supabase/migrations/2026-12-18_party_signups.sql.
 */
export function PartyButton({
  job,
  viewerId,
}: {
  job: Job;
  viewerId: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { count, full, label } = partyStanding(job);
  const mine = Boolean(
    viewerId && job.job_signups?.some((s) => s.user_id === viewerId),
  );
  const closed = job.status === "completed" || job.status === "expired";

  async function run(fn: "join_job" | "leave_job") {
    setBusy(true);
    setError(null);
    const { error: rpcError } = await createClient().rpc(fn, {
      p_code: job.code,
    });
    if (rpcError) {
      setError(rpcError.message);
      setBusy(false);
      return;
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="mt-3">
      <p className="tag-party-count" data-full={full}>
        {count === 0 ? "Nobody signed up yet" : label}
      </p>

      {viewerId && !closed && (
        <button
          type="button"
          className="tag-claim"
          data-mine={mine}
          disabled={busy || (full && !mine)}
          onClick={() => run(mine ? "leave_job" : "join_job")}
        >
          {busy
            ? "…"
            : mine
              ? "Leave this job"
              : full
                ? "Party is full"
                : "Sign up"}
        </button>
      )}

      {mine && <p className="tag-claim-note">You are on this one</p>}
      {error && <p className="tag-claim-error">{error}</p>}
    </div>
  );
}
