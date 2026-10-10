import type { Metadata } from "next";
import { FaithNav } from "@/components/FaithNav";
import {
  RELIGIONS,
  RELIGION_INTRO,
  RELIGION_OUTRO,
  type Religion,
} from "@/data/religions";

export const metadata: Metadata = {
  title: "Religions of the Old World",
  description:
    "Faith and tradition in Valegard — the seven Old World religions humanity carried behind the Barrier.",
};

export default function ReligionsPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <header className="text-center">
        <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
          Beyond the Barrier
        </p>
        <h1 className="mt-3 font-display text-4xl tracking-[0.1em] text-[#e9d4a6] sm:text-5xl">
          Religions of the Old World
        </h1>
        <p className="mt-4 font-serif text-lg italic text-[#b4a382]">
          Faith and tradition in Valegard
        </p>
      </header>

      <hr className="mx-auto my-12 w-24 border-0 border-t border-[rgba(196,171,126,0.35)]" />

      <section>
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          {RELIGION_INTRO.heading}
        </h2>
        <div className="mt-4 space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
          {RELIGION_INTRO.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>

      <FaithNav
        entries={RELIGIONS.map(({ slug, name }) => ({ slug, name }))}
      />

      <div className="mt-6">
        {RELIGIONS.map((religion) => (
          <FaithSection key={religion.slug} religion={religion} />
        ))}
      </div>

      <section className="mt-16 border-t border-[rgba(196,171,126,0.2)] pt-10">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          {RELIGION_OUTRO.heading}
        </h2>
        <div className="mt-4 space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
          {RELIGION_OUTRO.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>
    </div>
  );
}

function FaithSection({ religion }: { religion: Religion }) {
  return (
    <section id={religion.slug} className="scroll-mt-8 pt-14">
      <h2 className="font-display text-3xl tracking-[0.06em] text-[#e9d4a6]">
        {religion.name}
      </h2>

      {/* The structured details sit on parchment, like a temple plate. */}
      <div className="creed-plate mt-5">
        <dl>
          <PlateRow label="Also called" value={religion.alsoCalled} />
          <PlateRow label="Associated with" value={religion.associatedWith} />
          <PlateRow label="Symbol" value={religion.symbol} />
        </dl>
        <p className="creed-saying">
          &ldquo;{religion.saying}&rdquo;
        </p>
      </div>

      <div className="mt-6 space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
        {religion.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </section>
  );
}

function PlateRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="creed-row">
      <dt className="tag-label">{label}</dt>
      <dd className="creed-value">{value}</dd>
    </div>
  );
}
