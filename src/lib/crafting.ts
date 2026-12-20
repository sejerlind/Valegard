/*
 * The crafting engine: resources, recipes and what goes into them. Types
 * and pure helpers only, so client components can import it.
 *
 * See supabase/migrations/2026-12-20_crafting_tables.sql. Ingredient value,
 * highest material tier and craft requirement are not columns — they are
 * computed by the recipe_costs view, because every one of the workbook's
 * 411 recipes agreed with the formula and a stored total only drifts.
 */

export const MATERIAL_STATES = ["Raw", "Processed"] as const;
export type MaterialState = (typeof MATERIAL_STATES)[number];

export type Resource = {
  id: string;
  name: string;
  tier: number;
  family: string;
  rarity: string;
  base_value: number;
  properties: string | null;
  known_sources: string | null;
  primary_uses: string | null;
  weight: number | null;
  notes: string | null;
  state: MaterialState;
};

export const RESOURCE_SELECT =
  "id, name, tier, family, rarity, base_value, properties, known_sources, primary_uses, weight, notes, state";

export type Recipe = {
  id: string;
  name: string;
  /** A skill_branches key: smithing, alchemy and so on. */
  profession: string;
  tier: number;
  sale_value: number | null;
  category: string;
  effect: string | null;
  known: boolean;
  required_facility: string | null;
  required_site: string | null;
  weight: number | null;
  notes: string | null;
  output_resource_id: string | null;
  /** Recipe tier × 5, generated in the database. Never written from here. */
  base_xp: number;
};

export const RECIPE_SELECT =
  "id, name, profession, tier, sale_value, category, effect, known, required_facility, required_site, weight, notes, output_resource_id, base_xp";

export type Ingredient = {
  recipe_id: string;
  slot: number;
  resource_id: string;
  quantity: number;
};

export const INGREDIENT_SELECT = "recipe_id, slot, resource_id, quantity";

/** One row of the recipe_costs view: the arithmetic the sheet used to hold. */
export type RecipeCost = {
  recipe_id: string;
  ingredient_value: number;
  highest_material_tier: number;
  craft_requirement: number;
  ingredient_summary: string | null;
  ingredient_count: number;
};

export const COST_SELECT =
  "recipe_id, ingredient_value, highest_material_tier, craft_requirement, ingredient_summary, ingredient_count";

/** Everything the crafting screens are drawn from. */
export type CraftingData = {
  resources: Resource[];
  recipes: Recipe[];
  ingredients: Ingredient[];
  costs: RecipeCost[];
  /** Profession key to its display title, from skill_branches. */
  professions: { key: string; title: string }[];
};

/* ------------------------------------------------------------------ *
 * Formatting
 * ------------------------------------------------------------------ */

/** "11 gp", "1,250 gp" — trailing zeroes dropped, because most are whole. */
export function gp(amount: number | null): string {
  if (amount === null) return "—";
  const rounded = Math.round(amount * 100) / 100;
  return `${rounded.toLocaleString("en-GB")} gp`;
}

/** "3 lb", "0.1 lb". */
export function lb(weight: number | null): string {
  return weight === null ? "—" : `${weight} lb`;
}

/**
 * The craft DC, which 01 Rules puts at 8 + the craft requirement. Shown
 * beside a recipe so the DM does not have to add it up at the table.
 */
export function craftDc(craftRequirement: number): number {
  return 8 + craftRequirement;
}

/* ------------------------------------------------------------------ *
 * Searching
 * ------------------------------------------------------------------ */

/**
 * Case-insensitive match across the fields a DM would search by. Every
 * term has to hit something, so "iron tier 3" narrows rather than widens.
 */
export function matches(haystack: (string | number | null)[], query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;

  const hay = haystack
    .filter((v) => v !== null && v !== "")
    .join(" ")
    .toLowerCase();

  return terms.every((term) => hay.includes(term));
}

export function searchResources(resources: Resource[], query: string): Resource[] {
  return resources.filter((r) =>
    matches([r.id, r.name, r.family, r.rarity, r.state, r.primary_uses, r.notes], query),
  );
}

export function searchRecipes(
  recipes: Recipe[],
  query: string,
  titles: Record<string, string>,
): Recipe[] {
  return recipes.filter((r) =>
    matches(
      [r.id, r.name, titles[r.profession] ?? r.profession, r.category,
       r.required_facility, r.required_site, r.effect, r.notes],
      query,
    ),
  );
}

/* ------------------------------------------------------------------ *
 * Indexes
 * ------------------------------------------------------------------ */

export type CraftingIndex = {
  resourceById: Map<string, Resource>;
  costByRecipe: Map<string, RecipeCost>;
  ingredientsByRecipe: Map<string, Ingredient[]>;
  professionTitles: Record<string, string>;
  /** Recipes that use a given resource, for the "where is this used" count. */
  usedBy: Map<string, number>;
};

export function indexCrafting(data: CraftingData): CraftingIndex {
  const ingredientsByRecipe = new Map<string, Ingredient[]>();
  const usedBy = new Map<string, number>();

  for (const ingredient of data.ingredients) {
    const bucket = ingredientsByRecipe.get(ingredient.recipe_id);
    if (bucket) bucket.push(ingredient);
    else ingredientsByRecipe.set(ingredient.recipe_id, [ingredient]);

    usedBy.set(ingredient.resource_id, (usedBy.get(ingredient.resource_id) ?? 0) + 1);
  }

  for (const bucket of ingredientsByRecipe.values()) {
    bucket.sort((a, b) => a.slot - b.slot);
  }

  return {
    resourceById: new Map(data.resources.map((r) => [r.id, r])),
    costByRecipe: new Map(data.costs.map((c) => [c.recipe_id, c])),
    ingredientsByRecipe,
    professionTitles: Object.fromEntries(
      data.professions.map((p) => [p.key, p.title]),
    ),
    usedBy,
  };
}

/**
 * The next free id in a series — MAT181, REC412. The workbook numbered
 * them and the rest of the campaign refers to them that way, so a new row
 * carries on the sequence rather than inventing a key.
 */
export function nextId(prefix: string, existing: string[]): string {
  const highest = existing.reduce((high, id) => {
    const digits = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : NaN;
    return Number.isFinite(digits) && digits > high ? digits : high;
  }, 0);

  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}
