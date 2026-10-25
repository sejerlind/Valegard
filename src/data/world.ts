/*
 * Everything here comes from two sources and nothing else:
 *   - the player handout "What You Need to Know Before Making Your Character"
 *   - the labels printed on the city map (public/valegard-map-v2.webp)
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
  {
    name: "The Heights",
    tags: ["Government", "Nobility", "Temples"],
    map: { x: 53.5, y: 29.8 },
  },
  {
    name: "The Scholar's Quarter",
    tags: ["Learning", "Research", "Archives"],
    map: { x: 31.0, y: 36.8 },
  },
  {
    name: "The Market Quarter",
    tags: ["Trade", "Food", "People"],
    map: { x: 43.2, y: 46.6 },
  },
  {
    name: "The Foundries",
    tags: ["Industry", "Craft", "Production"],
    map: { x: 21.0, y: 51.6 },
  },
  {
    name: "The Warrens",
    tags: ["Homes", "People", "Opportunity"],
    map: { x: 68.9, y: 47.5 },
  },
  {
    name: "The Expedition Quarter",
    tags: ["Preparation", "Departure", "Discovery"],
    map: { x: 71.9, y: 68.4 },
  },
];

export type Landmark = {
  name: string;
  /** The parenthetical the map prints beneath the name, where it has one. */
  note?: string;
  map: MapPoint;
};

/** Labelled locations on the map, roughly north to south. */
export const LANDMARKS: Landmark[] = [
  { name: "The High Spire", note: "Grand Temple", map: { x: 46.0, y: 12.7 } },
  { name: "The Citadel", note: "City Hall", map: { x: 64.3, y: 17.6 } },
  { name: "The Grand Library", map: { x: 23.6, y: 23.5 } },
  { name: "The Gilded Stage", note: "Theatre", map: { x: 71.4, y: 28.0 } },
  { name: "The Collegium of Valegard", map: { x: 37.3, y: 28.8 } },
  { name: "Museum of the Old World", map: { x: 18.7, y: 31.4 } },
  { name: "The Scholar's Rest", note: "Tavern", map: { x: 42.0, y: 36.1 } },
  { name: "The Rooftop Commons", map: { x: 74.6, y: 42.0 } },
  { name: "The Emberworks", note: "Smelters", map: { x: 18.6, y: 42.9 } },
  { name: "The Great Market", map: { x: 44.7, y: 51.0 } },
  { name: "The Foundry Bell", map: { x: 18.8, y: 57.8 } },
  { name: "The Night Market", map: { x: 45.6, y: 60.3 } },
  {
    name: "The Lantern Cellar",
    note: "Performance",
    map: { x: 76.6, y: 60.7 },
  },
  { name: "The Heartwell", note: "Hospital", map: { x: 55.3, y: 61.4 } },
  { name: "The Fighting Pits", map: { x: 30.9, y: 63.5 } },
  {
    name: "The Skyworks",
    note: "Airship Repairs",
    map: { x: 89.3, y: 67.0 },
  },
  { name: "Saint Varis", note: "Temple", map: { x: 49.3, y: 69.9 } },
  { name: "The Deep Yards", note: "Warehouses", map: { x: 20.3, y: 70.3 } },
  { name: "The Wall of Names", note: "Memorial", map: { x: 58.7, y: 71.0 } },
  { name: "The Airship Docks", map: { x: 88.4, y: 74.9 } },
  { name: "The Expedition Hall", map: { x: 68.0, y: 75.4 } },
];

export type Gate = {
  name: string;
  note: string;
  map: MapPoint;
};

/** The three gates named on the map. */
export const GATES: Gate[] = [
  { name: "The Dawn Gate", note: "Main Gate", map: { x: 49.0, y: 95.8 } },
  { name: "The East Gate", note: "Expeditions", map: { x: 95.7, y: 46.7 } },
  { name: "North Gate", note: "Restricted Access", map: { x: 56.7, y: 3.0 } },
];
