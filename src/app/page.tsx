import Link from "next/link";

const LEAD = [
  "The last great city of humanity, and for most of its citizens, the entire world.",
  "For generations beyond counting, Valegard has stood beneath the protection of the Barrier, an immense magical boundary separating the city from the hostile world beyond. Inside, millions live their entire lives without ever crossing it.",
  "Outside lie the remains of the old world. Abandoned settlements. Forgotten roads. Overgrown forests. Ancient ruins. Lost mines. Strange environments. And creatures that have made the lands humanity once inhabited their own.",
  "Most people are perfectly happy staying on this side.",
];

const NAMES = ["Explorers", "Mercenaries", "Hunters", "Fools"];

export default function Home() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-20">
      <p className="display-caps text-center text-[0.6rem] text-[#9a8a6a]">
        Welcome to
      </p>
      <h1 className="mt-3 text-center font-display text-5xl tracking-[0.12em] text-[#e9d4a6] sm:text-6xl">
        VALEGARD
      </h1>

      <hr className="mx-auto my-10 w-24 border-0 border-t border-[rgba(196,171,126,0.35)]" />

      <div className="space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
        {LEAD.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}

        <p className="font-display text-xl tracking-[0.08em] text-[#e9d4a6]">
          You are not most people.
        </p>

        <p>
          Sooner or later, everyone in your group has found a reason to look
          beyond the Barrier. Money. Curiosity. Adventure. Knowledge. Faith.
          Rare materials. Something lost. Something to prove.
        </p>

        <p>
          Whatever your reason, you have joined the growing number of people
          willing to board an airship, leave the safety of Valegard behind and
          venture into the unknown.
        </p>

        <p className="flex flex-wrap gap-x-6 gap-y-2 py-2">
          {NAMES.map((name) => (
            <span
              key={name}
              className="display-caps text-[0.68rem] text-[#b99f71]"
            >
              {name}
            </span>
          ))}
        </p>

        <p>
          But most simply call them <em>Delvers</em>. And this is where your
          story begins.
        </p>
      </div>

      <section className="mt-16 border-t border-[rgba(196,171,126,0.2)] pt-10">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          Beyond the Barrier
        </h2>
        <p className="mt-4 font-serif text-lg leading-relaxed text-[#d8c6a4]">
          You begin as Level 1 characters operating out of an old workshop in
          Valegard. Before each expedition, several opportunities are pinned to
          the Job Board. You decide where to go. An airship takes you beyond the
          Barrier. From there, you are on your own.
        </p>
        <p className="mt-4 font-serif text-lg italic text-[#b99f71]">
          Explore. Gather. Fight. Discover. Extract. And hopefully come home
          with something worth the trip.
        </p>

        <Link
          href="/job-board"
          className="display-caps mt-8 inline-block border border-[rgba(196,171,126,0.4)] px-6 py-3 text-[0.62rem] text-[#e2cb9c] transition-colors hover:border-[#d8bf8d] hover:bg-[#d8bf8d] hover:text-[#1b120a]"
        >
          View the Job Board
        </Link>
      </section>
    </div>
  );
}
