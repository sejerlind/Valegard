import { createClient } from "@/lib/supabase/server";
import {
  COST_SELECT,
  INGREDIENT_SELECT,
  RECIPE_SELECT,
  RESOURCE_SELECT,
  type CraftingData,
  type Ingredient,
  type Recipe,
  type RecipeCost,
  type Resource,
} from "@/lib/crafting";

/*
 * Server-only half of the crafting data. Apart from crafting.ts because
 * that module is imported by client components, and next/headers cannot be
 * pulled into a client bundle.
 *
 * Row level security limits every one of these tables to an admin, so a
 * player calling this gets empty lists rather than a refusal.
 */

const EMPTY: CraftingData = {
  resources: [],
  recipes: [],
  ingredients: [],
  costs: [],
  professions: [],
};

/**
 * The whole engine in one trip: 180 resources, 411 recipes and their
 * 1,050 ingredient lines, as the workbook had them.
 *
 * It is loaded whole rather than paged because the screens search and
 * filter across all of it, and a DM looking for "the recipes that use
 * Iron Ore" wants an answer as they type. Supabase caps a select at 1,000
 * rows by default, so the ingredients are read in pages.
 */
export async function getCraftingData(): Promise<CraftingData> {
  const supabase = await createClient();

  const [resources, recipes, costs, professions] = await Promise.all([
    supabase.from("resources").select(RESOURCE_SELECT).order("id"),
    supabase.from("recipes").select(RECIPE_SELECT).order("id"),
    supabase.from("recipe_costs").select(COST_SELECT),
    supabase
      .from("skill_branches")
      .select("key, title")
      .eq("kind", "profession")
      .order("sort_order"),
  ]);

  if (!resources.data && !recipes.data) return EMPTY;

  return {
    resources: (resources.data ?? []) as Resource[],
    recipes: (recipes.data ?? []) as Recipe[],
    ingredients: await getIngredients(),
    costs: (costs.data ?? []) as RecipeCost[],
    professions: (professions.data ?? []) as { key: string; title: string }[],
  };
}

/**
 * Every ingredient line. PostgREST returns at most 1,000 rows a request,
 * and there are more than that, so this walks the range until a short page
 * comes back. Without it the last recipes would silently lose their
 * ingredients, which is exactly the kind of wrong that looks right.
 */
async function getIngredients(): Promise<Ingredient[]> {
  const supabase = await createClient();
  const page = 1000;
  const all: Ingredient[] = [];

  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("recipe_ingredients")
      .select(INGREDIENT_SELECT)
      .order("recipe_id")
      .order("slot")
      .range(from, from + page - 1);

    if (error || !data) break;
    all.push(...(data as Ingredient[]));
    if (data.length < page) break;
  }

  return all;
}
