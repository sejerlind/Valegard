import type { Metadata } from "next";
import Link from "next/link";
import { CityMap } from "@/components/CityMap";
import { byKind } from "@/lib/map-markers";
import { getMapMarkers, getMapSettings } from "@/lib/map-markers-server";
import { slugify } from "@/lib/slug";
import {
  BARRIER,
  SETTING,
  UNKNOWN,
  WORKSHOP,
  WORLD_MOTTO,
  WORLD_QUOTES,
} from "@/data/world";

export const metadata: Metadata = {
  title: "About the World",
  description:
    "Valegard, the Barrier, and the districts of the last great city of humanity.",
};

/*
 * The map is read from the database on every request, so a place the DM
 * adds is on the page at once rather than at the next deploy.
 */
export const dynamic = "force-dynamic";

export default async function WorldPage() {
  const [markers, settings] = await Promise.all([
    getMapMarkers(),
    getMapSettings(),
  ]);
  const districts = byKind(markers, "district");
  const landmarks = byKind(markers, "landmark");
  const gates = byKind(markers, "gate");

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <header className="text-center">
        <p className="display-caps text-[0.6rem] text-[#9a8a6a]">
          {WORLD_MOTTO}
        </p>
        <h1 className="mt-3 font-display text-4xl tracking-[0.12em] text-[#e9d4a6] sm:text-5xl">
          About the World
        </h1>
        <p className="mx-auto mt-5 max-w-lg font-serif text-lg italic leading-relaxed text-[#b4a382]">
          &ldquo;{WORLD_QUOTES.walls}&rdquo;
        </p>
      </header>

      <hr className="mx-auto my-12 w-24 border-0 border-t border-[rgba(196,171,126,0.35)]" />

      <section className="mx-auto max-w-3xl">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          {SETTING.heading}
        </h2>
        <div className="mt-4 space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
          {SETTING.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>

      <section className="mt-14">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          {BARRIER.heading}
        </h2>
        <p className="mt-4 flex flex-wrap gap-x-8 gap-y-2 font-display text-xl tracking-[0.08em] text-[#e9d4a6]">
          {BARRIER.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
      </section>

      <section className="mt-16">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">The City</h2>

        <figure className="mt-5">
          <CityMap markers={markers} drawNames={settings.draw_names} />
          <figcaption className="mt-3 text-center font-serif text-sm italic text-[#9a8a6a]">
            Valegard, and the Barrier that holds it. Point at a label to read
            it; click to jump to its entry below.
          </figcaption>
        </figure>

        <h3 className="display-caps mt-12 text-[0.6rem] text-[#9a8a6a]">
          The Districts
        </h3>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {districts.map((district) => (
            <li
              key={district.id}
              id={`entry-${slugify(district.name)}`}
              className="district-card"
            >
              <p className="district-name">{district.name}</p>
              <p className="district-tags">{district.note}</p>
            </li>
          ))}
        </ul>

        <h3 className="display-caps mt-12 text-[0.6rem] text-[#9a8a6a]">
          Landmarks
        </h3>
        <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {landmarks.map((landmark) => (
            <li
              key={landmark.id}
              id={`entry-${slugify(landmark.name)}`}
              className="flex items-baseline justify-between gap-4 border-b border-dotted border-[rgba(196,171,126,0.2)] pb-1.5 font-serif text-[#d8c6a4]"
            >
              <span>{landmark.name}</span>
              {landmark.note && (
                <span className="shrink-0 text-sm italic text-[#9a8a6a]">
                  {landmark.note}
                </span>
              )}
            </li>
          ))}
        </ul>

        <h3 className="display-caps mt-12 text-[0.6rem] text-[#9a8a6a]">
          The Gates
        </h3>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {gates.map((gate) => (
            <li
              key={gate.id}
              id={`entry-${slugify(gate.name)}`}
              className="district-card"
            >
              <p className="district-name">{gate.name}</p>
              <p className="district-tags">{gate.note}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto mt-16 max-w-3xl">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          {WORKSHOP.heading}
        </h2>
        <div className="mt-4 space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
          {WORKSHOP.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl border-t border-[rgba(196,171,126,0.2)] pt-10">
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          {UNKNOWN.heading}
        </h2>
        <div className="mt-4 space-y-5 font-serif text-lg leading-relaxed text-[#d8c6a4]">
          {UNKNOWN.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>

        <p className="mt-10 text-center font-serif text-lg italic text-[#b99f71]">
          &ldquo;{WORLD_QUOTES.tomorrow}&rdquo;
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link href="/religions" className="world-link">
            Religions of the Old World
          </Link>
          <Link href="/job-board" className="world-link">
            The Job Board
          </Link>
        </div>
      </section>
    </div>
  );
}
