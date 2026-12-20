"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  MATERIAL_STATES,
  gp,
  lb,
  nextId,
  searchResources,
  type CraftingIndex,
  type Resource,
} from "@/lib/crafting";

/** How many rows before the list asks to be narrowed instead. */
const PAGE = 60;

/**
 * The resource database. Writes go straight to the table: the admin policy
 * on it already says only an admin may, and there is no rule about a
 * resource beyond the checks the columns make themselves.
 */
export function ResourcePanel({
  resources,
  index,
  onDone,
  onError,
}: {
  resources: Resource[];
  index: CraftingIndex;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [tier, setTier] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const families = useMemo(
    () => [...new Set(resources.map((r) => r.family))].sort(),
    [resources],
  );
  const rarities = useMemo(
    () => [...new Set(resources.map((r) => r.rarity))].sort(),
    [resources],
  );

  const found = useMemo(() => {
    const byTier = tier
      ? resources.filter((r) => r.tier === Number(tier))
      : resources;
    return searchResources(byTier, query);
  }, [resources, query, tier]);

  const shown = showAll ? found : found.slice(0, PAGE);
  const open = editing ? (resources.find((r) => r.id === editing) ?? null) : null;

  async function remove(resource: Resource) {
    const used = index.usedBy.get(resource.id) ?? 0;
    if (used > 0) {
      onError(
        `${resource.name} is an ingredient in ${used} ${used === 1 ? "recipe" : "recipes"}. Take it out of those first.`,
      );
      return;
    }

    setBusy(true);
    const { error } = await createClient()
      .from("resources")
      .delete()
      .eq("id", resource.id);
    setBusy(false);

    if (error) return onError(error.message);
    onDone(`${resource.name} deleted.`);
  }

  return (
    <div>
      <div className="data-toolbar">
        <input
          className="admin-input admin-input-md"
          placeholder="Search name, id, family, use…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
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
        <span className="data-count">
          {found.length} of {resources.length}
        </span>
        <button
          type="button"
          className="admin-button"
          onClick={() => {
            setAdding(!adding);
            setEditing(null);
          }}
        >
          {adding ? "Cancel" : "New resource"}
        </button>
      </div>

      {/*
        * The form sits above the table rather than inside it. The table
        * scrolls sideways, and a form in a scrolled row drags the rows
        * out from under the reader as it opens.
        */}
      {adding && (
        <div className="mt-4">
          <ResourceForm
            families={families}
            rarities={rarities}
            nextKey={nextId("MAT", resources.map((r) => r.id))}
            onDone={(message) => {
              setAdding(false);
              onDone(message);
            }}
            onError={onError}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}

      {open && (
        <div className="mt-4">
          <ResourceForm
            resource={open}
            families={families}
            rarities={rarities}
            onDone={(message) => {
              setEditing(null);
              onDone(message);
            }}
            onError={onError}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      <div className="data-table mt-4">
        <div className="data-head">
          <span>ID</span>
          <span>Name</span>
          <span>Tier</span>
          <span>Family</span>
          <span>Rarity</span>
          <span className="text-right">Value</span>
          <span className="text-right">Weight</span>
          <span>State</span>
          <span className="text-right">Used by</span>
          <span />
        </div>

        {shown.map((resource) => (
            <div
              key={resource.id}
              className="data-row"
              data-editing={editing === resource.id}
            >
              <span className="data-id">{resource.id}</span>
              <span className="data-name">{resource.name}</span>
              <span>{resource.tier}</span>
              <span className="data-dim">{resource.family}</span>
              <span className="data-dim">{resource.rarity}</span>
              <span className="text-right">{gp(resource.base_value)}</span>
              <span className="text-right data-dim">{lb(resource.weight)}</span>
              <span className="data-dim">{resource.state}</span>
              <span className="text-right data-dim">
                {index.usedBy.get(resource.id) ?? 0}
              </span>
              <span className="flex justify-end gap-2">
                <button
                  type="button"
                  className="data-action"
                  onClick={() => {
                    setEditing(editing === resource.id ? null : resource.id);
                    setAdding(false);
                  }}
                >
                  {editing === resource.id ? "Close" : "Edit"}
                </button>
                <button
                  type="button"
                  className="data-action data-action-danger"
                  disabled={busy}
                  onClick={() => remove(resource)}
                >
                  Delete
                </button>
              </span>
            </div>
        ))}

        {found.length === 0 && (
          <p className="data-empty">Nothing matches that.</p>
        )}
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
 * One resource
 * ------------------------------------------------------------------ */

function ResourceForm({
  resource,
  families,
  rarities,
  nextKey,
  onDone,
  onError,
  onCancel,
}: {
  resource?: Resource;
  families: string[];
  rarities: string[];
  /** Suggested id for a new row, carrying on the workbook's numbering. */
  nextKey?: string;
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState({
    id: resource?.id ?? nextKey ?? "",
    name: resource?.name ?? "",
    tier: String(resource?.tier ?? 1),
    family: resource?.family ?? families[0] ?? "",
    rarity: resource?.rarity ?? rarities[0] ?? "Common",
    base_value: String(resource?.base_value ?? 0),
    weight: resource?.weight === null || resource?.weight === undefined ? "" : String(resource.weight),
    state: resource?.state ?? "Raw",
    properties: resource?.properties ?? "",
    known_sources: resource?.known_sources ?? "",
    primary_uses: resource?.primary_uses ?? "",
    notes: resource?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof draft) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function save() {
    if (!/^MAT\d+$/.test(draft.id.trim())) {
      return onError("An id looks like MAT181 — the rest of the campaign refers to it.");
    }
    if (!draft.name.trim()) return onError("A resource needs a name.");

    const tier = Number(draft.tier);
    if (!Number.isInteger(tier) || tier < 1 || tier > 10) {
      return onError("Tier is a whole number from 1 to 10.");
    }

    const value = Number(draft.base_value);
    if (!Number.isFinite(value) || value < 0) {
      return onError("Base value is a number, zero or more.");
    }

    const weight = draft.weight.trim() === "" ? null : Number(draft.weight);
    if (weight !== null && (!Number.isFinite(weight) || weight < 0)) {
      return onError("Weight is a number, zero or more, or leave it empty.");
    }

    const row = {
      id: draft.id.trim(),
      name: draft.name.trim(),
      tier,
      family: draft.family.trim(),
      rarity: draft.rarity.trim(),
      base_value: value,
      weight,
      state: draft.state,
      properties: draft.properties.trim() || null,
      known_sources: draft.known_sources.trim() || null,
      primary_uses: draft.primary_uses.trim() || null,
      notes: draft.notes.trim() || null,
    };

    setBusy(true);
    const supabase = createClient();
    const result = resource
      ? await supabase.from("resources").update(row).eq("id", resource.id)
      : await supabase.from("resources").insert(row);
    setBusy(false);

    if (result.error) return onError(result.error.message);
    onDone(resource ? `${row.name} saved.` : `${row.name} added.`);
  }

  return (
    <div className="admin-panel admin-form">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="ID">
          <input
            className="admin-input"
            value={draft.id}
            disabled={Boolean(resource)}
            onChange={(e) => set("id")(e.target.value)}
          />
        </Field>
        <Field label="Name" wide>
          <input
            className="admin-input"
            value={draft.name}
            onChange={(e) => set("name")(e.target.value)}
          />
        </Field>
        <Field label="Tier">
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
        </Field>
        <Field label="Family">
          <input
            className="admin-input"
            list="resource-families"
            value={draft.family}
            onChange={(e) => set("family")(e.target.value)}
          />
          <datalist id="resource-families">
            {families.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </Field>
        <Field label="Rarity">
          <input
            className="admin-input"
            list="resource-rarities"
            value={draft.rarity}
            onChange={(e) => set("rarity")(e.target.value)}
          />
          <datalist id="resource-rarities">
            {rarities.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <Field label="State">
          <select
            className="admin-input"
            value={draft.state}
            onChange={(e) => set("state")(e.target.value)}
          >
            {MATERIAL_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Base value (gp)">
          <input
            className="admin-input"
            inputMode="decimal"
            value={draft.base_value}
            onChange={(e) => set("base_value")(e.target.value)}
          />
        </Field>
        <Field label="Weight (lb)">
          <input
            className="admin-input"
            inputMode="decimal"
            value={draft.weight}
            onChange={(e) => set("weight")(e.target.value)}
          />
        </Field>
      </div>

      <Field label="Properties">
        <input
          className="admin-input"
          value={draft.properties}
          onChange={(e) => set("properties")(e.target.value)}
        />
      </Field>
      <Field label="Known sources">
        <input
          className="admin-input"
          value={draft.known_sources}
          onChange={(e) => set("known_sources")(e.target.value)}
        />
      </Field>
      <Field label="Primary uses">
        <input
          className="admin-input"
          value={draft.primary_uses}
          onChange={(e) => set("primary_uses")(e.target.value)}
        />
      </Field>
      <Field label="Notes">
        <input
          className="admin-input"
          value={draft.notes}
          onChange={(e) => set("notes")(e.target.value)}
        />
      </Field>

      <p className="admin-hint mt-0">
        Changing a base value reprices every recipe this is an ingredient in
        — that sum is computed, not stored.
      </p>

      <div className="flex flex-wrap gap-3">
        <button type="button" className="admin-button" disabled={busy} onClick={save}>
          {busy ? "Saving…" : resource ? "Save" : "Add"}
        </button>
        <button type="button" className="admin-button-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <span className="admin-label">{label}</span>
      {children}
    </div>
  );
}
