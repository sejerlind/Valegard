"use client";

import { useMemo, useState } from "react";
import { RecipeSharing } from "@/components/admin/RecipeSharing";
import { createClient } from "@/lib/supabase/client";
import {
  craftDc,
  describeVisibility,
  gp,
  nextId,
  playerLabel,
  recipeVisibility,
  searchRecipes,
  type CraftingIndex,
  type CraftingPlayer,
  type Ingredient,
  type Recipe,
  type Resource,
} from "@/lib/crafting";

const PAGE = 50;

/** An ingredient line being edited, before it is a row. */
type Line = { resource_id: string; quantity: string };

/**
 * Recipes, and what goes into them. Ingredient value, craft requirement
 * and the summary are read from the recipe_costs view rather than typed:
 * they follow from the lines below each recipe.
 */
export function RecipePanel({
  recipes,
  resources,
  index,
  professions,
  players,
  onDone,
  onError,
}: {
  recipes: Recipe[];
  resources: Resource[];
  index: CraftingIndex;
  professions: { key: string; title: string }[];
  players: CraftingPlayer[];
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [profession, setProfession] = useState("");
  const [tier, setTier] = useState("");
  const [seenBy, setSeenBy] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const found = useMemo(() => {
    let list = recipes;
    if (profession) list = list.filter((r) => r.profession === profession);
    if (tier) list = list.filter((r) => r.tier === Number(tier));

    /*
     * "Who can see it" narrows like the other two. A player's own id picks
     * out what that one delver can read, the whole-party switch included,
     * which is the question a DM actually asks: what is on their screen?
     */
    if (seenBy === "hidden" || seenBy === "shared" || seenBy === "everyone") {
      list = list.filter(
        (r) => recipeVisibility(r, index.viewersByRecipe.get(r.id)) === seenBy,
      );
    } else if (seenBy) {
      list = list.filter(
        (r) =>
          r.shared_with_all ||
          (index.viewersByRecipe.get(r.id) ?? []).includes(seenBy),
      );
    }

    return searchRecipes(list, query, index.professionTitles);
  }, [
    recipes,
    query,
    profession,
    tier,
    seenBy,
    index.professionTitles,
    index.viewersByRecipe,
  ]);

  const shown = showAll ? found : found.slice(0, PAGE);
  const open = editing ? (recipes.find((r) => r.id === editing) ?? null) : null;
  const shared = sharing ? (recipes.find((r) => r.id === sharing) ?? null) : null;

  const categories = useMemo(
    () => [...new Set(recipes.map((r) => r.category))].sort(),
    [recipes],
  );
  const facilities = useMemo(
    () =>
      [...new Set(
        recipes.map((r) => r.required_facility).filter(Boolean) as string[],
      )].sort(),
    [recipes],
  );

  async function remove(recipe: Recipe) {
    setBusy(true);
    /* The ingredient lines go with it: the foreign key cascades. */
    const { error } = await createClient()
      .from("recipes")
      .delete()
      .eq("id", recipe.id);
    setBusy(false);

    if (error) return onError(error.message);
    onDone(`${recipe.name} deleted.`);
  }

  return (
    <div>
      <div className="data-toolbar">
        <input
          className="admin-input admin-input-md"
          placeholder="Search name, id, category, effect…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className="admin-input admin-input-md"
          value={profession}
          onChange={(event) => setProfession(event.target.value)}
        >
          <option value="">Any profession</option>
          {professions.map((p) => (
            <option key={p.key} value={p.key}>
              {p.title}
            </option>
          ))}
        </select>
        <select
          className="admin-input admin-input-sm"
          value={tier}
          onChange={(event) => setTier(event.target.value)}
        >
          <option value="">Any tier</option>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((t) => (
            <option key={t} value={t}>
              Tier {t}
            </option>
          ))}
        </select>
        <select
          className="admin-input admin-input-md"
          value={seenBy}
          onChange={(event) => setSeenBy(event.target.value)}
        >
          <option value="">Seen by anyone</option>
          <option value="hidden">Hidden from players</option>
          <option value="shared">Shared with some</option>
          <option value="everyone">Open to the party</option>
          {players.length > 0 && (
            <optgroup label="On one delver's screen">
              {players.map((player) => (
                <option key={player.user_id} value={player.user_id}>
                  {playerLabel(player)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <span className="data-count">
          {found.length} of {recipes.length}
        </span>
        <button
          type="button"
          className="admin-button"
          onClick={() => {
            setAdding(!adding);
            setEditing(null);
            setSharing(null);
          }}
        >
          {adding ? "Cancel" : "New recipe"}
        </button>
      </div>

      {adding && (
        <div className="mt-4">
          <RecipeForm
            resources={resources}
            professions={professions}
            categories={categories}
            facilities={facilities}
            lines={[]}
            nextKey={nextId("REC", recipes.map((r) => r.id))}
            onDone={(message) => {
              setAdding(false);
              onDone(message);
            }}
            onError={onError}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}

      {/*
        * Above the table, not inside it: the table scrolls sideways, and a
        * form in a scrolled row drags the rows out from under the reader.
        * Keyed by id so moving to another recipe starts its form fresh.
        */}
      {open && (
        <div className="mt-4">
          <RecipeForm
            key={open.id}
            recipe={open}
            resources={resources}
            professions={professions}
            categories={categories}
            facilities={facilities}
            lines={(index.ingredientsByRecipe.get(open.id) ?? []).map(
              (i: Ingredient) => ({
                resource_id: i.resource_id,
                quantity: String(i.quantity),
              }),
            )}
            onDone={(message) => {
              setEditing(null);
              onDone(message);
            }}
            onError={onError}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      {/* Same place, same reason. Keyed so it opens on the row's own state. */}
      {shared && (
        <div className="mt-4">
          <RecipeSharing
            key={shared.id}
            recipe={shared}
            players={players}
            viewers={index.viewersByRecipe.get(shared.id) ?? []}
            onDone={(message) => {
              setSharing(null);
              onDone(message);
            }}
            onError={onError}
            onCancel={() => setSharing(null)}
          />
        </div>
      )}

      <div className="data-table data-table-recipes mt-4">
        <div className="data-head">
          <span>ID</span>
          <span>Name</span>
          <span>Profession</span>
          <span>Tier</span>
          <span>Ingredients</span>
          <span className="text-right">Cost</span>
          <span className="text-right">Sells</span>
          <span className="text-right">DC</span>
          <span>Seen by</span>
          <span />
        </div>

        {shown.map((recipe) => {
          const cost = index.costByRecipe.get(recipe.id);
          const viewers = index.viewersByRecipe.get(recipe.id);
          const visibility = recipeVisibility(recipe, viewers);

          return (
            <div
              key={recipe.id}
              className="data-row"
              data-editing={editing === recipe.id || sharing === recipe.id}
            >
              <span className="data-id">{recipe.id}</span>
              <span className="data-name">
                {recipe.name}
                {recipe.known && <span className="data-flag">Known</span>}
              </span>
              <span className="data-dim">
                {index.professionTitles[recipe.profession] ?? recipe.profession}
              </span>
              <span>{recipe.tier}</span>
              <span className="data-dim data-summary">
                {cost?.ingredient_summary ?? "—"}
              </span>
              <span className="text-right">{gp(cost?.ingredient_value ?? 0)}</span>
              <span className="text-right">{gp(recipe.sale_value)}</span>
              <span className="text-right data-dim">
                {cost ? craftDc(cost.craft_requirement) : "—"}
              </span>
              <span>
                <span className={`data-seen data-seen-${visibility}`}>
                  {describeVisibility(recipe, viewers)}
                </span>
              </span>
              <span className="flex justify-end gap-2">
                <button
                  type="button"
                  className="data-action"
                  onClick={() => {
                    setSharing(sharing === recipe.id ? null : recipe.id);
                    setEditing(null);
                    setAdding(false);
                  }}
                >
                  {sharing === recipe.id ? "Close" : "Share"}
                </button>
                <button
                  type="button"
                  className="data-action"
                  onClick={() => {
                    setEditing(editing === recipe.id ? null : recipe.id);
                    setSharing(null);
                    setAdding(false);
                  }}
                >
                  {editing === recipe.id ? "Close" : "Edit"}
                </button>
                <button
                  type="button"
                  className="data-action data-action-danger"
                  disabled={busy}
                  onClick={() => remove(recipe)}
                >
                  Delete
                </button>
              </span>
            </div>
          );
        })}

        {found.length === 0 && <p className="data-empty">Nothing matches that.</p>}
      </div>

      {!showAll && found.length > PAGE && (
        <button
          type="button"
          className="admin-button-quiet mt-4"
          onClick={() => setShowAll(true)}
        >
          Show the other {found.length - PAGE}
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * One recipe, and its ingredients
 * ------------------------------------------------------------------ */

function RecipeForm({
  recipe,
  resources,
  professions,
  categories,
  facilities,
  lines: initialLines,
  nextKey,
  onDone,
  onError,
  onCancel,
}: {
  recipe?: Recipe;
  resources: Resource[];
  professions: { key: string; title: string }[];
  categories: string[];
  facilities: string[];
  lines: Line[];
  nextKey?: string;
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState({
    id: recipe?.id ?? nextKey ?? "",
    name: recipe?.name ?? "",
    profession: recipe?.profession ?? professions[0]?.key ?? "",
    tier: String(recipe?.tier ?? 1),
    category: recipe?.category ?? categories[0] ?? "",
    sale_value: recipe?.sale_value === null || recipe?.sale_value === undefined ? "" : String(recipe.sale_value),
    weight: recipe?.weight === null || recipe?.weight === undefined ? "" : String(recipe.weight),
    required_facility: recipe?.required_facility ?? "",
    required_site: recipe?.required_site ?? "",
    output_resource_id: recipe?.output_resource_id ?? "",
    known: recipe?.known ?? false,
    effect: recipe?.effect ?? "",
    notes: recipe?.notes ?? "",
  });
  const [lines, setLines] = useState<Line[]>(initialLines);
  const [busy, setBusy] = useState(false);

  const byId = useMemo(
    () => new Map(resources.map((r) => [r.id, r])),
    [resources],
  );

  /* The same sum the recipe_costs view does, so the DM sees it as they type. */
  const preview = useMemo(() => {
    let value = 0;
    let highest = 0;
    for (const line of lines) {
      const resource = byId.get(line.resource_id);
      const qty = Number(line.quantity);
      if (!resource || !Number.isFinite(qty)) continue;
      value += qty * resource.base_value;
      highest = Math.max(highest, resource.tier);
    }
    const requirement = Math.max(Number(draft.tier) || 0, highest);
    return { value, highest, requirement };
  }, [lines, byId, draft.tier]);

  const set = (key: keyof typeof draft) => (value: string | boolean) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function save() {
    if (!/^REC\d+$/.test(draft.id.trim())) {
      return onError("An id looks like REC412.");
    }
    if (!draft.name.trim()) return onError("A recipe needs a name.");
    if (!draft.category.trim()) return onError("A recipe needs a category.");

    const tier = Number(draft.tier);
    if (!Number.isInteger(tier) || tier < 1 || tier > 10) {
      return onError("Tier is a whole number from 1 to 10.");
    }

    const clean = lines
      .map((line) => ({
        resource_id: line.resource_id,
        quantity: Number(line.quantity),
      }))
      .filter((line) => line.resource_id);

    if (clean.some((line) => !Number.isInteger(line.quantity) || line.quantity < 1)) {
      return onError("Every ingredient needs a whole quantity of 1 or more.");
    }
    if (new Set(clean.map((l) => l.resource_id)).size !== clean.length) {
      return onError("The same resource twice is one line with a bigger number.");
    }

    const row = {
      id: draft.id.trim(),
      name: draft.name.trim(),
      profession: draft.profession,
      tier,
      category: draft.category.trim(),
      sale_value: draft.sale_value.trim() === "" ? null : Number(draft.sale_value),
      weight: draft.weight.trim() === "" ? null : Number(draft.weight),
      required_facility: draft.required_facility.trim() || null,
      required_site: draft.required_site.trim() || null,
      output_resource_id: draft.output_resource_id || null,
      known: draft.known,
      effect: draft.effect.trim() || null,
      notes: draft.notes.trim() || null,
    };

    setBusy(true);
    const supabase = createClient();
    const result = recipe
      ? await supabase.from("recipes").update(row).eq("id", recipe.id)
      : await supabase.from("recipes").insert(row);

    if (result.error) {
      setBusy(false);
      return onError(result.error.message);
    }

    /* One call, one transaction: a bad line cannot leave it with none. */
    const { error: linesError } = await supabase.rpc("set_recipe_ingredients", {
      p_recipe_id: row.id,
      p_lines: clean,
    });
    setBusy(false);

    if (linesError) return onError(linesError.message);
    onDone(recipe ? `${row.name} saved.` : `${row.name} added.`);
  }

  return (
    <div className="admin-panel admin-form">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <span className="admin-label">ID</span>
          <input
            className="admin-input"
            value={draft.id}
            disabled={Boolean(recipe)}
            onChange={(e) => set("id")(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <span className="admin-label">Name</span>
          <input
            className="admin-input"
            value={draft.name}
            onChange={(e) => set("name")(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Profession</span>
          <select
            className="admin-input"
            value={draft.profession}
            onChange={(e) => set("profession")(e.target.value)}
          >
            {professions.map((p) => (
              <option key={p.key} value={p.key}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="admin-label">Tier</span>
          <select
            className="admin-input"
            value={draft.tier}
            onChange={(e) => set("tier")(e.target.value)}
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="admin-label">Category</span>
          <input
            className="admin-input"
            list="recipe-categories"
            value={draft.category}
            onChange={(e) => set("category")(e.target.value)}
          />
          <datalist id="recipe-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div>
          <span className="admin-label">Sells for (gp)</span>
          <input
            className="admin-input"
            inputMode="decimal"
            value={draft.sale_value}
            onChange={(e) => set("sale_value")(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Weight (lb)</span>
          <input
            className="admin-input"
            inputMode="decimal"
            value={draft.weight}
            onChange={(e) => set("weight")(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Facility</span>
          <input
            className="admin-input"
            list="recipe-facilities"
            value={draft.required_facility}
            onChange={(e) => set("required_facility")(e.target.value)}
          />
          <datalist id="recipe-facilities">
            {facilities.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </div>
        <div>
          <span className="admin-label">Special site</span>
          <input
            className="admin-input"
            placeholder="Only if it must be crafted out there"
            value={draft.required_site}
            onChange={(e) => set("required_site")(e.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Produces a resource</span>
          <select
            className="admin-input"
            value={draft.output_resource_id}
            onChange={(e) => set("output_resource_id")(e.target.value)}
          >
            <option value="">An item, not a resource</option>
            {resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} · {r.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-end gap-3 pb-2">
          <input
            type="checkbox"
            checked={draft.known}
            onChange={(e) => set("known")(e.target.checked)}
          />
          <span className="font-serif text-sm text-[#c4ab7e]">
            The party knows this recipe
          </span>
        </label>
      </div>

      {!recipe && (
        <p className="admin-hint">
          A new recipe is hidden from every player until you share it. Add
          it, then use Share on its row to name who may see it — or to open
          it to the whole party. The flag above is the fiction: whether the
          party has the recipe in hand.
        </p>
      )}

      <div>
        <span className="admin-label">Effect or use</span>
        <input
          className="admin-input"
          value={draft.effect}
          onChange={(e) => set("effect")(e.target.value)}
        />
      </div>
      <div>
        <span className="admin-label">Notes</span>
        <input
          className="admin-input"
          value={draft.notes}
          onChange={(e) => set("notes")(e.target.value)}
        />
      </div>

      {/* Ingredients ------------------------------------------------ */}
      <div>
        <span className="admin-label">Ingredients</span>

        <div className="flex flex-col gap-2">
          {lines.map((line, i) => (
            <div key={i} className="flex flex-wrap items-center gap-3">
              <input
                className="admin-input admin-input-xs"
                inputMode="numeric"
                value={line.quantity}
                onChange={(e) =>
                  setLines(lines.map((l, j) =>
                    j === i ? { ...l, quantity: e.target.value } : l,
                  ))
                }
              />
              <span className="font-serif text-sm text-[#7d6a4d]">×</span>
              <select
                className="admin-input admin-input-md"
                value={line.resource_id}
                onChange={(e) =>
                  setLines(lines.map((l, j) =>
                    j === i ? { ...l, resource_id: e.target.value } : l,
                  ))
                }
              >
                <option value="">Pick a resource…</option>
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.name} (T{r.tier}, {gp(r.base_value)})
                  </option>
                ))}
              </select>
              <span className="font-serif text-sm text-[#8d7a59]">
                {(() => {
                  const resource = byId.get(line.resource_id);
                  const qty = Number(line.quantity);
                  return resource && Number.isFinite(qty)
                    ? gp(qty * resource.base_value)
                    : "";
                })()}
              </span>
              <button
                type="button"
                className="data-action data-action-danger"
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="admin-button-quiet mt-3"
          onClick={() => setLines([...lines, { resource_id: "", quantity: "1" }])}
        >
          Add an ingredient
        </button>

        <p className="admin-hint">
          Costs {gp(preview.value)} in materials · highest material tier{" "}
          {preview.highest || "—"} · craft requirement {preview.requirement},
          so DC {craftDc(preview.requirement)}. All three are computed from
          these lines, never typed.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="button" className="admin-button" disabled={busy} onClick={save}>
          {busy ? "Saving…" : recipe ? "Save" : "Add"}
        </button>
        <button type="button" className="admin-button-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
