import type { Metadata } from "next";
import Link from "next/link";
import { DelverAdmin } from "@/components/admin/DelverAdmin";
import { JobAdmin } from "@/components/admin/JobAdmin";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { SkillTreeAdmin } from "@/components/admin/SkillTreeAdmin";
import { getAdminJobLog } from "@/lib/job-log-server";
import { getAdminSkills } from "@/lib/skills-server";
import { createClient, getUser, isAdmin } from "@/lib/supabase/server";
import type { Job } from "@/lib/jobs";

export const metadata: Metadata = {
  title: "Workshop Admin",
  robots: { index: false, follow: false },
};

/** Always reflects the database as it is right now, never a cached copy. */
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const [user, admin] = await Promise.all([getUser(), isAdmin()]);

  if (!admin) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="font-display text-2xl tracking-[0.1em] text-[#e9d4a6]">
          Not an admin
        </h1>
        <p className="mt-4 font-serif text-[#b4a382]">
          You are signed in as {user?.email}, but that account is not in the
          admins table, so it cannot change the board.
        </p>
        <p className="mt-4 font-serif text-sm text-[#9a8a6a]">
          Add it by running the grant statement in
          supabase/migrations/2026-12-17_admin_auth.sql.
        </p>
        <div className="mt-8 flex justify-center gap-4">
          <SignOutButton />
          <Link href="/job-board" className="admin-button-quiet">
            Back to the board
          </Link>
        </div>
      </div>
    );
  }

  /*
   * Admins get every posting, hidden and completed included: the extra
   * select policy in the migration widens what RLS returns for them.
   */
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("code", { ascending: true });

  /* Who is on each posting. Players never see these addresses. */
  const [{ data: partyRows }, skills, log] = await Promise.all([
    supabase.rpc("admin_parties"),
    getAdminSkills(),
    getAdminJobLog(),
  ]);
  const parties: Record<string, string[]> = {};
  for (const row of (partyRows ?? []) as { code: string; member: string }[]) {
    (parties[row.code] ??= []).push(row.member);
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(196,171,126,0.2)] pb-6">
        <div>
          <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
            Delvers&rsquo; Workshop
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-[0.1em] text-[#e9d4a6]">
            The Job Board
          </h1>
          <p className="mt-2 font-serif text-sm text-[#9a8a6a]">
            Signed in as {user?.email}
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/job-board" className="admin-button-quiet">
            View board
          </Link>
          <SignOutButton />
        </div>
      </header>

      {/* A landmark-navigation extension stamps data-landmark-index onto
          every real landmark before React hydrates, and a <nav> is one
          wherever it sits. Same suppression as the layout's wrappers, and
          the same scope: this element only, nothing inside it. */}
      <nav className="mb-10 flex flex-wrap gap-4" suppressHydrationWarning>
        <a href="#board" className="toc-chip">
          The board
        </a>
        <a href="#training" className="toc-chip">
          Training
          {skills.requests.length > 0 && (
            <span className="admin-chip ml-2">{skills.requests.length}</span>
          )}
        </a>
        <a href="#tree" className="toc-chip">
          The tree
        </a>
        <Link href="/admin/crafting" className="toc-chip toc-chip-away">
          Crafting
          <span aria-hidden="true" className="ml-2 opacity-60">
            &rarr;
          </span>
        </Link>
        {/* An admin reaches the Archive with the posting tools in hand, so
            it belongs on the bench beside the rest of the workshop and not
            only in the site nav. */}
        <Link href="/chat" className="toc-chip toc-chip-away">
          The Archive
          <span aria-hidden="true" className="ml-2 opacity-60">
            &rarr;
          </span>
        </Link>
      </nav>

      <section id="board" className="scroll-mt-8">
        {error ? (
          <p className="admin-error">
            Could not load postings: {error.message}
          </p>
        ) : (
          <JobAdmin initialJobs={(data ?? []) as Job[]} parties={parties} />
        )}
      </section>

      <section
        id="training"
        className="mt-16 scroll-mt-8 border-t border-[rgba(196,171,126,0.2)] pt-10"
      >
        <h2 className="mb-2 font-display text-2xl tracking-[0.1em] text-[#e9d4a6]">
          Training
        </h2>
        <p className="mb-8 font-serif text-[#8d7a59]">
          What each delver has earned, what they are asking to buy, the
          profession levels you keep by hand, and the record of what they
          have been on.
        </p>
        <DelverAdmin
          delvers={skills.delvers}
          requests={skills.requests}
          branches={skills.branches}
          levels={skills.levels}
          jobs={(data ?? []).map((job) => ({
            id: job.id,
            code: job.code,
            title: job.title,
          }))}
          log={log}
        />
      </section>

      <section
        id="tree"
        className="mt-16 scroll-mt-8 border-t border-[rgba(196,171,126,0.2)] pt-10"
      >
        <h2 className="mb-2 font-display text-2xl tracking-[0.1em] text-[#e9d4a6]">
          The tree
        </h2>
        <p className="mb-8 font-serif text-[#8d7a59]">
          The nodes themselves: what they cost, what unlocks them, and which
          are drafted. Changes show on every delver&rsquo;s tree at once.
        </p>
        <SkillTreeAdmin branches={skills.branches} nodes={skills.nodes} />
      </section>
    </div>
  );
}
