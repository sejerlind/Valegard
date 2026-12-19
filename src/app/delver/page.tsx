import type { Metadata } from "next";
import Link from "next/link";
import { JobTag } from "@/components/JobTag";
import { CharacterForm } from "@/components/CharacterForm";
import {
  getJoinedJobs,
  getMyCharacter,
  getPartyNames,
} from "@/lib/jobs-server";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Your Delver",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function DelverPage() {
  const [user, joined, character] = await Promise.all([
    getUser(),
    getJoinedJobs(),
    getMyCharacter(),
  ]);
  const names = await getPartyNames(joined);

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <header className="text-center">
        <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
          Delvers&rsquo; Workshop
        </p>
        <h1 className="mt-3 font-display text-4xl tracking-[0.12em] text-[#e9d4a6]">
          Your Delver
        </h1>
        <p className="mt-4 font-serif text-[#b4a382]">{user?.email}</p>
      </header>

      <hr className="mx-auto my-12 w-24 border-0 border-t border-[rgba(196,171,126,0.35)]" />

      <section className="mb-14">
        <h2 className="display-caps mb-4 text-[0.65rem] text-[#9a8a6a]">
          Your character
        </h2>
        {user && <CharacterForm userId={user.id} character={character} />}
      </section>

      <section>
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          Jobs you have signed up for
        </h2>

        {joined.length === 0 ? (
          <div className="mt-6 rounded-sm border border-[rgba(196,171,126,0.22)] bg-black/20 px-6 py-10 text-center">
            <p className="font-serif text-lg text-[#b4a382]">
              You are not on any expedition. The board is full of work.
            </p>
            <Link
              href="/job-board"
              className="display-caps mt-6 inline-block border border-[rgba(196,171,126,0.4)] px-6 py-3 text-[0.62rem] text-[#e2cb9c] transition-colors hover:border-[#d8bf8d] hover:bg-[#d8bf8d] hover:text-[#1b120a]"
            >
              Find a job
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid items-start gap-10 sm:grid-cols-2">
            {joined.map((job, index) => (
              <JobTag
                key={job.id}
                job={job}
                index={index}
                viewerId={user?.id ?? null}
                names={names}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-16 border-t border-[rgba(196,171,126,0.2)] pt-10 text-center">
        <p className="font-serif text-lg italic text-[#b99f71]">
          &ldquo;Within these walls we endure. Beyond them, we discover.&rdquo;
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link href="/job-board" className="world-link">
            The Job Board
          </Link>
          <Link href="/world" className="world-link">
            About the World
          </Link>
        </div>
      </section>
    </div>
  );
}
