"use client";

import { useEffect, useState } from "react";

type Entry = { slug: string; name: string };

/**
 * Jump links for the religions page, with the section you are currently
 * reading highlighted. Rendered twice: a fixed rail in the left margin on
 * wide screens, and an inline list everywhere else.
 */
export function FaithNav({ entries }: { entries: Entry[] }) {
  const [active, setActive] = useState<string>(entries[0]?.slug ?? "");

  useEffect(() => {
    const sections = entries
      .map(({ slug }) => document.getElementById(slug))
      .filter((el): el is HTMLElement => el !== null);

    if (sections.length === 0) return;

    const onScreen = new Map<string, boolean>();

    /*
     * The margins shrink the viewport to a band near the top, so the active
     * section is the one being read rather than whatever is merely visible.
     */
    const observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          onScreen.set(record.target.id, record.isIntersecting);
        }

        const current = sections.find((section) => onScreen.get(section.id));
        if (current) setActive(current.id);
      },
      { rootMargin: "-12% 0px -72% 0px" },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [entries]);

  return (
    <>
      {/* Both navs carry suppressHydrationWarning for the reason the layout
          gives: a landmark-navigation extension stamps data-landmark-index
          onto them before React hydrates. It covers these two elements and
          nothing within them. */}
      <nav
        aria-label="Jump to a faith"
        className="toc-rail"
        suppressHydrationWarning
      >
        <p className="display-caps mb-3 text-[0.55rem] text-[#7d6a4d]">
          The Seven
        </p>
        <ul className="space-y-1">
          {entries.map(({ slug, name }) => (
            <li key={slug}>
              <a
                href={`#${slug}`}
                className="toc-link"
                data-active={slug === active}
                aria-current={slug === active ? "true" : undefined}
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <nav
        aria-label="The faiths"
        className="toc-inline mt-14"
        suppressHydrationWarning
      >
        <h2 className="display-caps text-[0.65rem] text-[#9a8a6a]">
          The Seven
        </h2>
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {entries.map(({ slug, name }) => (
            <li key={slug}>
              <a
                href={`#${slug}`}
                className="toc-chip"
                data-active={slug === active}
                aria-current={slug === active ? "true" : undefined}
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
