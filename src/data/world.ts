/*
 * Everything here comes from two sources and nothing else:
 *   - the player handout "What You Need to Know Before Making Your Character"
 *   - the labels printed on the city map (public/valegard-map-v2.webp)
 * Do not add lore that is not in one of those.
 *
 * The places on the map used to live here as the source of truth. They are
 * rows in public.map_markers now, so the DM can add one from the website;
 * what is left at the bottom of this file is the fallback for a site whose
 * migration has not been run.
 */

import type {
  MapMarker,
  MarkerKind,
  MarkerLabel,
  MarkerSize,
} from "@/lib/map-markers";
import { slugify } from "@/lib/slug";

export const WORLD_MOTTO = "Our Last Horizon";

export const WORLD_QUOTES = {
  walls: "Within these walls we endure. Beyond them, we discover.",
  tomorrow: "A smaller world. A brighter tomorrow.",
};

export const BARRIER = {
  heading: "The Barrier",
  lines: ["Protection.", "Survival.", "A Second Chance."],
};

export const SETTING = {
  heading: "The Setting",
  body: [
    "You have grown up in Valegard, a massive city protected by an ancient magical Barrier. For as long as anyone can remember, the Barrier has kept the city safe from the world outside.",
    "Beyond it is a dangerous wilderness filled with monsters, ruins and places that are still largely unexplored.",
    "People do travel beyond the Barrier. Expeditions leave the city to explore, hunt creatures, gather resources and recover things from the old world. Airships are commonly used to carry expeditions out and bring them home again.",
    "Inside the Barrier, life is much closer to what you would expect from a normal D&D city. There are craftsmen, merchants, temples, scholars, guards, criminals, nobles and everything else that comes with a huge city.",
    "Space is limited and extremely valuable. Valegard has been built as densely as possible, with narrow streets, buildings packed together and newer structures built around and on top of older ones.",
  ],
};

export const WORKSHOP = {
  heading: "The Workshop",
  body: [
    "At the beginning of the campaign, the party will come into possession of an old workshop with a storefront facing one of Valegard's major markets.",
    "The workshop will become your shared home base.",
    "Crafting and gathering will be a bigger part of this campaign than normal D&D, but your character does not need to be a crafter. You can decide whether that side of the game interests your character as we play.",
  ],
};

export const UNKNOWN = {
  heading: "What You Do Not Know",
  body: [
    "You don't need to make up much about the world outside Valegard.",
    "Exactly what is out there, what happened in the past and how much of what you've been told is actually true are things you'll discover during the campaign.",
  ],
};

/* ------------------------------------------------------------------ *
 * The map                                                             *
 * ------------------------------------------------------------------ */

/**
 * The art the markers are placed on.
 *
 * Whether the map draws names over it is not decided here any more: it is
 * the draw_names row in public.map_settings, which the DM switches from
 * /admin/map. Replace this file with a nameless export and throw that
 * switch, and every "named on the map" marker appears.
 */
export const MAP_ART = {
  src: "/valegard-map-v2.webp",
  width: 1536,
  height: 1024,
};

/**
 * The map as it was before the markers moved into Postgres, kept as the
 * fallback for a deploy that lands before the migration has been run. It
 * is not the source of truth any more: public.map_markers is, and these
 * same rows are seeded there by 2026-12-21_map_markers.sql.
 *
 * Nothing here is secret — every one of these names is printed on the map
 * itself. A place the party has not found yet is added by the DM from
 * /admin/map and lives only in the database.
 */
export const FALLBACK_MARKERS: MapMarker[] = [
  m("The Heights", "Government · Nobility · Temples", "district", 53.5, 29.8, "always", 10),
  m("The Scholar's Quarter", "Learning · Research · Archives", "district", 31.0, 36.8, "always", 20),
  m("The Market Quarter", "Trade · Food · People", "district", 43.2, 46.6, "always", 30),
  m("The Foundries", "Industry · Craft · Production", "district", 21.0, 51.6, "always", 40),
  m("The Warrens", "Homes · People · Opportunity", "district", 68.9, 47.5, "always", 50),
  m("The Expedition Quarter", "Preparation · Departure · Discovery", "district", 71.9, 68.4, "always", 60),

  m("The High Spire", "Grand Temple", "landmark", 46.0, 12.7, "hover", 100),
  m("The Citadel", "City Hall", "landmark", 64.3, 17.6, "hover", 110),
  m("The Grand Library", "", "landmark", 23.6, 23.5, "hover", 120),
  m("The Gilded Stage", "Theatre", "landmark", 71.4, 28.0, "hover", 130),
  m("The Collegium of Valegard", "", "landmark", 37.3, 28.8, "hover", 140),
  m("Museum of the Old World", "", "landmark", 18.7, 31.4, "hover", 150),
  m("The Scholar's Rest", "Tavern", "landmark", 42.0, 36.1, "hover", 160),
  m("The Rooftop Commons", "", "landmark", 74.6, 42.0, "hover", 170),
  m("The Emberworks", "Smelters", "landmark", 18.6, 42.9, "hover", 180),
  m("The Great Market", "", "landmark", 44.7, 51.0, "hover", 190),
  m("The Foundry Bell", "", "landmark", 18.8, 57.8, "hover", 200),
  m("The Night Market", "", "landmark", 45.6, 60.3, "hover", 210),
  m("The Lantern Cellar", "Performance", "landmark", 76.6, 60.7, "hover", 220),
  m("The Heartwell", "Hospital", "landmark", 55.3, 61.4, "hover", 230),
  m("The Fighting Pits", "", "landmark", 30.9, 63.5, "hover", 240),
  m("The Skyworks", "Airship Repairs", "landmark", 89.3, 67.0, "hover", 250),
  m("Saint Varis", "Temple", "landmark", 49.3, 69.9, "hover", 260),
  m("The Deep Yards", "Warehouses", "landmark", 20.3, 70.3, "hover", 270),
  m("The Wall of Names", "Memorial", "landmark", 58.7, 71.0, "hover", 280),
  m("The Airship Docks", "", "landmark", 88.4, 74.9, "hover", 290),
  m("The Expedition Hall", "", "landmark", 68.0, 75.4, "hover", 300),

  m("The Dawn Gate", "Main Gate", "gate", 49.0, 95.8, "hover", 400),
  m("The East Gate", "Expeditions", "gate", 95.7, 46.7, "hover", 410),
  m("North Gate", "Restricted Access", "gate", 56.7, 3.0, "hover", 420),
];

/** The id is the slug here rather than a uuid: these rows have no database
 *  row to be identified by, and the page keys and anchors off the slug. */
function m(
  name: string,
  note: string,
  kind: MarkerKind,
  x: number,
  y: number,
  label: MarkerLabel,
  sort_order: number,
): MapMarker {
  return {
    id: slugify(name),
    name,
    note,
    kind,
    x,
    y,
    label,
    /* Matches the backfill in 2026-12-21_map_marker_size.sql: the
       districts carried the map before sizes were the DM's to set. */
    size: (kind === "district" ? "large" : "medium") as MarkerSize,
    is_visible: true,
    sort_order,
  };
}
