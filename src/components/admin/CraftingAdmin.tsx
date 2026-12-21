"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ResourcePanel } from "@/components/admin/ResourcePanel";
import { RecipePanel } from "@/components/admin/RecipePanel";
import { indexCrafting, type CraftingData } from "@/lib/crafting";

type Tab = "resources" | "recipes";

/**
 * The crafting half of the campaign workbook, on the site. 03 Resources
 * and 04 Recipes & Items, with 04b's ingredient rows folded into the
 * recipe that owns them — which is how a DM thinks about them, and how
 * the database stores them.
 */
export function CraftingAdmin({ data }: { data: CraftingData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("resources");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const index = useMemo(() => indexCrafting(data), [data]);

  function done(message: string) {
    setNotice(message);
    setError(null);
    router.refresh();
  }

  function failed(message: string) {
    setError(message);
    setNotice(null);
  }

  if (data.resources.length === 0 && data.recipes.length === 0) {
    return (
      <div className="admin-panel text-center">
        <p className="font-serif text-[#b4a382]">
          No crafting data yet. Run{" "}
          <span className="text-[#c9a861]">
            supabase/migrations/2026-12-20_crafting_tables.sql
          </span>{" "}
          and then{" "}
          <span className="text-[#c9a861]">
            supabase/private/2026-12-20_crafting_seed.sql
          </span>
          , and the workbook&rsquo;s 180 resources and 411 recipes appear
          here.
        </p>
      </div>
    );
  }

  /*
   * Resources but no recipes is not an empty database — it is a read the
   * database refused, because this page asks every recipe for the column
   * the visibility migration adds and a select that names a missing
   * column fails whole. Said plainly here, because the alternative is a
   * recipes tab that reads zero and looks like the truth.
   */
  if (data.recipes.length === 0) {
    return (
      <div className="admin-panel text-center">
        <p className="font-serif text-[#b4a382]">
          {data.resources.length} resources, and no recipes. Run{" "}
          <span className="text-[#c9a861]">
            supabase/migrations/2026-12-20_recipe_visibility.sql
          </span>{" "}
          — the recipes here are read with the column it adds, so until it
          has been run the database answers with nothing at all.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-3">
        <button
          type="button"
          className="filter-chip"
          aria-pressed={tab === "resources"}
          onClick={() => setTab("resources")}
        >
          Resources · {data.resources.length}
        </button>
        <button
          type="button"
          className="filter-chip"
          aria-pressed={tab === "recipes"}
          onClick={() => setTab("recipes")}
        >
          Recipes · {data.recipes.length}
        </button>
      </div>

      {notice && <p className="admin-notice">{notice}</p>}
      {error && (
        <p role="alert" className="admin-error mb-5">
          {error}
        </p>
      )}

      {tab === "resources" ? (
        <ResourcePanel
          resources={data.resources}
          index={index}
          onDone={done}
          onError={failed}
        />
      ) : (
        <RecipePanel
          recipes={data.recipes}
          resources={data.resources}
          index={index}
          professions={data.professions}
          players={data.players}
          onDone={done}
          onError={failed}
        />
      )}
    </div>
  );
}
