import { createClient } from "@/lib/supabase/server";
import {
  COST_SELECT,
  INGREDIENT_SELECT,
  RECIPE_SELECT,
  RESOURCE_SELECT,
  VIEWER_SELECT,
  type CraftingData,
  type CraftingPlayer,
  type Ingredient,
  type Recipe,
  type RecipeCost,
  type RecipeViewer,
  type Resource,
} from "@/lib/crafting";

/*
 * Server-only half of the crafting data. Apart from crafting.ts because
 * that module is imported by client components, and next/headers cannot be
 * pulled into a client bundle.
 *
 * Nothing here filters by account. Row level security decides what comes
 * back: everything for the DM, and for a player the recipes shared with
 * them, those recipes' ingredient lines and the materials those name. A
 * player with nothing shared gets empty lists rather than a refusal.
 */

const EMPTY: CraftingData = {
  resources: [],
  recipes: [],
  ingredients: [],
  costs: [],
  professions: [],
  viewers: [],
  players: [],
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

  const [resources, recipes, costs, professions, viewers, players] =
    await Promise.all([
      supabase.from("resources").select(RESOURCE_SELECT).order("id"),
      supabase.from("recipes").select(RECIPE_SELECT).order("id"),
      supabase.from("recipe_costs").select(COST_SELECT),
      supabase
        .from("skill_branches")
        .select("key, title")
        .eq("kind", "profession")
        .order("sort_order"),
      supabase.from("recipe_viewers").select(VIEWER_SELECT),
      /*
       * The accounts the DM may share with. admin_delvers() is already the
       * campaign's one list of players — character name and address, every
       * signed-up account — and it returns nothing to a player, so the
       * picker simply does not appear for them.
       */
      supabase.rpc("admin_delvers"),
    ]);

  if (!resources.data && !recipes.data) return EMPTY;

  return {
    resources: (resources.data ?? []) as Resource[],
    recipes: (recipes.data ?? []) as Recipe[],
    ingredients: await getIngredients(),
    costs: (costs.data ?? []) as RecipeCost[],
    professions: (professions.data ?? []) as { key: string; title: string }[],
    viewers: (viewers.data ?? []) as RecipeViewer[],
    players: ((players.data ?? []) as CraftingPlayer[]).map((p) => ({
      user_id: p.user_id,
      email: p.email,
      character_name: p.character_name,
    })),
  };
}

/**
 * The same read, for a player's own page. It is deliberately not a
 * narrower query: the policies in 2026-12-20_recipe_visibility.sql are
 * what decide whose recipes these are, and a where clause here would be a
 * second copy of that rule, free to drift from it.
 */
export async function getSharedRecipes(): Promise<CraftingData> {
  return getCraftingData();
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
