"use client";

import { useMemo, useState } from "react";
import {
  craftDc,
  gp,
  indexCrafting,
  lb,
  searchRecipes,
  type CraftingData,
} from "@/lib/crafting";

/**
 * The recipes the DM has shown this delver, and nothing else. There is no
 * filtering here to get that right: row level security answered the read
 * with the shared recipes alone, so what arrives is already the book.
 *
 * See supabase/migrations/2026-12-20_recipe_visibility.sql. A recipe is in
 * here because the DM named this account a viewer of it, or opened it to
 * the whole party; its ingredient lines and the materials they name came
 * out with it, and nothing else in the resource database did.
 */
export function RecipeBook({ data }: { data: CraftingData }) {
  const [query, setQuery] = useState("");
  const index = useMemo(() => indexCrafting(data), [data]);

  const found = useMemo(
    () => searchRecipes(data.recipes, query, index.professionTitles),
    [data.recipes, query, index.professionTitles],
  );

  if (data.recipes.length === 0) {
    return (
      <div className="rounded-sm border border-[rgba(196,171,126,0.22)] bg-black/20 px-6 py-10 text-center">
        <p className="font-serif text-lg text-[#b4a382]">
          Nothing has been written out for you yet.
        </p>
        <p className="mt-3 font-serif text-sm text-[#8d7a59]">
          A recipe appears here when the DM shares it — with the party, or
          with you alone. Until then the workshop&rsquo;s books stay shut.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input
          className="admin-input admin-input-md"
          placeholder="Search your recipes…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="data-count">
          {found.length} of {data.recipes.length}
        </span>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {found.map((recipe) => {
          const cost = index.costByRecipe.get(recipe.id);
          const lines = index.ingredientsByRecipe.get(recipe.id) ?? [];

          return (
            <article key={recipe.id} className="recipe-card">
              <header className="recipe-card-head">
                <h3 className="recipe-card-title">{recipe.name}</h3>
                <span className="recipe-card-tier">Tier {recipe.tier}</span>
              </header>

              <p className="recipe-card-line">
                {index.professionTitles[recipe.profession] ?? recipe.profession}
                {" · "}
                {recipe.category}
                {recipe.known && <span className="data-flag ml-2">Known</span>}
              </p>

              {recipe.effect && (
                <p className="recipe-card-effect">{recipe.effect}</p>
              )}

              <dl className="recipe-card-facts">
                <div>
                  <dt>Materials</dt>
                  <dd>{gp(cost?.ingredient_value ?? 0)}</dd>
                </div>
                <div>
                  <dt>Craft DC</dt>
                  <dd>{cost ? craftDc(cost.craft_requirement) : "—"}</dd>
                </div>
                <div>
                  <dt>Sells for</dt>
                  <dd>{gp(recipe.sale_value)}</dd>
                </div>
                <div>
                  <dt>Weight</dt>
                  <dd>{lb(recipe.weight)}</dd>
                </div>
              </dl>

              {lines.length > 0 && (
                <ul className="recipe-card-lines">
                  {lines.map((line) => {
                    const resource = index.resourceById.get(line.resource_id);
                    return (
                      <li key={line.slot}>
                        <span className="recipe-card-qty">
                          {line.quantity} ×
                        </span>{" "}
                        {resource?.name ?? line.resource_id}
                        {resource && (
                          <span className="recipe-card-dim">
                            {" "}
                            · tier {resource.tier} · {gp(resource.base_value)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {(recipe.required_facility || recipe.required_site) && (
                <p className="recipe-card-where">
                  {[recipe.required_facility, recipe.required_site]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}

              {recipe.notes && (
                <p className="recipe-card-dim mt-2 font-serif text-sm">
                  {recipe.notes}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {found.length === 0 && (
        <p className="data-empty">Nothing in your book matches that.</p>
      )}
    </div>
  );
}
