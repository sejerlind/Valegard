"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Job } from "@/lib/jobs";

/**
 * Claiming goes through a database function, not a table update: players
 * may take a posting but must not be able to rewrite the reward along
 * with it. See supabase/migrations/2026-12-18_claiming.sql.
 */
export function ClaimButton({
  job,
  viewerId,
}: {
  job: Job;
  viewerId: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!viewerId) return null;
  if (job.status === "completed" || job.status === "expired") return null;

  const mine = job.claimed_by === viewerId;
  const takenByOther = job.claimed_by !== null && !mine;

  async function run(fn: "claim_job" | "release_job") {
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

  if (takenByOther)
    return <p className="tag-claim-note">Taken by another party</p>;

  return (
    <div className="mt-3">
      <button
        type="button"
        className="tag-claim"
        data-mine={mine}
        disabled={busy}
        onClick={() => run(mine ? "release_job" : "claim_job")}
      >
        {busy ? "…" : mine ? "Give it back" : "Claim this job"}
      </button>
      {mine && <p className="tag-claim-note">Your party has this one</p>}
      {error && <p className="tag-claim-error">{error}</p>}
    </div>
  );
}
