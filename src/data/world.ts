/*
 * Everything here comes from two sources and nothing else:
 *   - the player handout "What You Need to Know Before Making Your Character"
 *   - the labels printed on the city map (public/valegard-map.webp)
 * Do not add lore that is not in one of those.
 */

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

/** Where a label sits on the map, as a percentage of the image. */
export type MapPoint = { x: number; y: number };

export type District = {
  name: string;
  tags: string[];
  map: MapPoint;
};

/** District names and their taglines, exactly as printed on the map. */
export const DISTRICTS: District[] = [
  { name: "The Heights", tags: ["Government", "Nobility", "Temples"], map: { x: 55.0, y: 28.8 },
  },
  {
    name: "The Scholar's Quarter",
    tags: ["Learning", "Research", "Archives"],
    map: { x: 30.3, y: 34.0 },
  },
  { name: "The Market Quarter", tags: ["Trade", "Food", "People"], map: { x: 43.0, y: 46.7 },
  },
  { name: "The Foundries", tags: ["Industry", "Craft", "Production"], map: { x: 19.9, y: 49.8 },
  },
  { name: "The Warrens", tags: ["Homes", "People", "Opportunity"], map: { x: 69.9, y: 45.1 },
  },
  {
    name: "The Expedition Quarter",
    tags: ["Preparation", "Departure", "Discovery"],
    map: { x: 72.3, y: 65.2 },
  },
];

export type Landmark = {
  name: string;
  /** The parenthetical the map prints beneath the name, where it has one. */
  note?: string;
  map: MapPoint;
};

/** Labelled locations on the map. */
export const LANDMARKS: Landmark[] = [
  { name: "The High Spire", note: "Grand Temple", map: { x: 46.4, y: 13.2 } },
  { name: "The Citadel", note: "City Hall", map: { x: 65.8, y: 21.2 } },
  { name: "The Grand Library", map: { x: 28.1, y: 24.5 } },
  { name: "The Collegium", map: { x: 32.3, y: 38.7 } },
  { name: "The Emberworks", note: "Smelters", map: { x: 16.7, y: 41.3 } },
  { name: "The Deep Yards", note: "Warehouses", map: { x: 19.7, y: 68.4 } },
  { name: "The Great Market", map: { x: 42.3, y: 51.5 } },
  { name: "Your Workshop", map: { x: 50.6, y: 53.3 } },
  { name: "The Heartwell", note: "Hospital", map: { x: 55.7, y: 61.1 } },
  { name: "Saint Varis", note: "Temple", map: { x: 51.6, y: 67.1 } },
  { name: "The Expedition Hall", map: { x: 67.3, y: 76.5 } },
  { name: "The Airship Docks", map: { x: 84.7, y: 71.1 } },
];

export type Gate = {
  name: string;
  note: string;
  map: MapPoint;
};

/** The three gates named on the map. */
export const GATES: Gate[] = [
  { name: "The Dawn Gate", note: "Main Gate", map: { x: 49.6, y: 94.5 } },
  { name: "The East Gate", note: "Expeditions", map: { x: 95.6, y: 45.1 } },
  { name: "North Gate", note: "Restricted Access", map: { x: 55.7, y: 2.7 } },
];
