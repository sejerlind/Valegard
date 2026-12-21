"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { playerLabel, type CraftingPlayer, type Recipe } from "@/lib/crafting";

/**
 * Who may see one recipe. A recipe starts the DM's alone and leaves that
 * state only here: either by being opened to the whole party, or by naming
 * the players who may read it.
 *
 * It writes straight away rather than waiting on the recipe form, because
 * sharing is what a DM does at the table — the party finds a schematic and
 * one person is reading it a moment later.
 */
export function RecipeSharing({
  recipe,
  players,
  viewers,
  onDone,
  onError,
  onCancel,
}: {
  recipe: Recipe;
  players: CraftingPlayer[];
  /** Account ids already named on this recipe. */
  viewers: string[];
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}) {
  const [all, setAll] = useState(recipe.shared_with_all);
  /*
   * Kept even while `all` is on, so turning the party-wide switch back off
   * returns the recipe to the people it was shared with rather than to
   * nobody.
   */
  const [picked, setPicked] = useState<string[]>(viewers);
  const [busy, setBusy] = useState(false);

  function toggle(userId: string) {
    setPicked((ids) =>
      ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId],
    );
  }

  async function apply(shareWithAll: boolean, userIds: string[]) {
    setBusy(true);
    const supabase = createClient();

    const { error } = await supabase
      .from("recipes")
      .update({ shared_with_all: shareWithAll })
      .eq("id", recipe.id);

    if (error) {
      setBusy(false);
      return onError(error.message);
    }

    /* One call, one transaction, the way the ingredient lines are written. */
    const { error: viewerError } = await supabase.rpc("set_recipe_viewers", {
      p_recipe_id: recipe.id,
      p_user_ids: userIds,
    });
    setBusy(false);

    if (viewerError) return onError(viewerError.message);

    onDone(
      shareWithAll
        ? `${recipe.name} is open to the whole party.`
        : userIds.length === 0
          ? `${recipe.name} is hidden from everyone.`
          : `${recipe.name} shared with ${userIds.length} ${
              userIds.length === 1 ? "player" : "players"
            }.`,
    );
  }

  return (
    <div className="admin-panel admin-form">
      <div>
        <span className="admin-label">Who sees it</span>
        <p className="font-serif text-[#e9d4a6]">
          {recipe.id} · {recipe.name}
        </p>
        <p className="admin-hint">
          Nobody but you, until you say otherwise here. A shared recipe
          carries its ingredient lines and the materials they name out with
          it; nothing else in the database follows. This is not the same as
          the party knowing the recipe — that is the flag on the recipe
          itself.
        </p>
      </div>

      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={all}
          onChange={(event) => setAll(event.target.checked)}
        />
        <span className="font-serif text-sm text-[#e2cb9c]">
          Every player can see this recipe
        </span>
      </label>

      <div>
        <span className="admin-label">Or only these players</span>

        {players.length === 0 ? (
          <p className="font-serif text-sm text-[#8d7a59]">
            No accounts yet. Add players in Authentication → Users and they
            appear here.
          </p>
        ) : (
          <div
            className="flex flex-col gap-2"
            /* Dimmed, not disabled: the ticks are still what an untick of
             * the party-wide switch falls back to. */
            style={all ? { opacity: 0.45 } : undefined}
          >
            {players.map((player) => (
              <label key={player.user_id} className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={picked.includes(player.user_id)}
                  onChange={() => toggle(player.user_id)}
                />
                <span className="font-serif text-sm text-[#c4ab7e]">
                  {playerLabel(player)}
                </span>
                <span className="font-serif text-xs text-[#7d6a4d]">
                  {player.email}
                </span>
              </label>
            ))}
          </div>
        )}

        {all && (
          <p className="admin-hint">
            The party-wide switch is on, so these ticks are not what decides
            it. Turn it off and the recipe goes back to the players named
            here.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="admin-button"
          disabled={busy}
          onClick={() => apply(all, picked)}
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          className="admin-button-quiet"
          disabled={busy}
          onClick={() => {
            setAll(false);
            setPicked([]);
            apply(false, []);
          }}
        >
          Hide it from everyone
        </button>
        <button type="button" className="admin-button-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
