/*
 * The rings are the distance bands beyond the Barrier: Ring 1 sits closest
 * to the city, Ring 5 is the furthest an expedition goes.
 *
 * A job stores only its ring number, in Supabase. The names live here
 * because they are lore rather than per-posting data.
 *
 * >>> Fill in the five names in rings.json. <<<
 * Until a name is set the tag just reads "Ring II", so nothing breaks while
 * they are blank — and nothing is invented on your behalf.
 */

import ringData from "./rings.json";

export type Ring = {
  ring: number;
  /** Leave empty until you have named it. */
  name: string;
  /** Optional one-liner, shown nowhere yet. */
  blurb?: string;
};

export const RING_MIN = 1;
export const RING_MAX = 5;

/*
 * The names live in rings.json so the MCP server can read the same file:
 * it runs as plain Node and cannot import TypeScript.
 */
export const RINGS: Ring[] = ringData;

const NUMERALS = ["I", "II", "III", "IV", "V"];

/** "II" for 2. Falls back to the digits if the ring is off the scale. */
export function ringNumeral(ring: number): string {
  return NUMERALS[ring - 1] ?? String(ring);
}

export function findRing(ring: number): Ring | undefined {
  return RINGS.find((entry) => entry.ring === ring);
}

/**
 * "Ring II — The Reach" once named, "Ring II" while the name is blank,
 * and null when the posting has no ring set.
 */
export function formatRing(ring: number | null): string | null {
  if (ring === null) return null;

  const label = `Ring ${ringNumeral(ring)}`;
  const name = findRing(ring)?.name.trim();
  return name ? `${label} — ${name}` : label;
}
