import type { Metadata } from "next";
import { JobBoard } from "@/components/JobBoard";
import { getJobs, getPartyNames } from "@/lib/jobs-server";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Job Board",
  description:
    "Expedition postings pinned at the workshop, waiting for a crew willing to cross the Barrier.",
};

/*
 * Rendered per request, not cached: the board is read as the signed-in
 * account now, so a shared cached copy would be wrong.
 */
export const dynamic = "force-dynamic";

export default async function JobBoardPage() {
  /* Independent, so they go together; the names need the jobs first. */
  const [{ jobs, source, message }, user] = await Promise.all([
    getJobs(),
    getUser(),
  ]);
  const names = await getPartyNames(jobs);

  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <header className="mb-12 text-center">
        <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
          Delvers&rsquo; Workshop · Valegard
        </p>
        <h1 className="mt-3 font-display text-4xl tracking-[0.14em] text-[#e9d4a6] sm:text-5xl">
          THE JOB BOARD
        </h1>
        <p className="mx-auto mt-5 max-w-xl font-serif text-lg leading-relaxed text-[#b4a382]">
          Everything currently pinned to the board. Take what you can carry,
          and be at the airfield before the airship leaves without you.
        </p>
      </header>

      {source === "fallback" && message && (
        <p className="mb-8 border border-[rgba(196,171,126,0.25)] bg-black/25 px-4 py-3 text-center font-serif text-sm text-[#b4a382]">
          {message}
        </p>
      )}

      <JobBoard jobs={jobs} viewerId={user?.id ?? null} names={names} />
    </div>
  );
}
