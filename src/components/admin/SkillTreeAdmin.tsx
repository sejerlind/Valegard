"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatGold, type SkillBranch, type SkillNode } from "@/lib/skills";

/**
 * Shaping the tree: what nodes exist, what they cost, what unlocks what.
 *
 * Admins write skill_nodes through the table, not a function: the admin
 * policy on it already says only an admin may, and there is no rule about
 * a node beyond the column checks the database makes itself.
 */
export function SkillTreeAdmin({
  branches,
  nodes,
}: {
  branches: SkillBranch[];
  nodes: SkillNode[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ordered = useMemo(
    () =>
      [...branches].sort(
        (a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title),
      ),
    [branches],
  );

  const byBranch = useMemo(() => {
    const map = new Map<string, SkillNode[]>();
    for (const node of nodes) {
      const bucket = map.get(node.branch);
      if (bucket) bucket.push(node);
      else map.set(node.branch, [node]);
    }
    for (const bucket of map.values()) bucket.sort((a, b) => a.tier - b.tier);
    return map;
  }, [nodes]);

  function done(message: string) {
    setBusy(false);
    setEditing(null);
    setAdding(null);
    setError(null);
    setNotice(message);
    router.refresh();
  }

  async function toggleVisible(node: SkillNode) {
    setError(null);
    const { error: updateError } = await createClient()
      .from("skill_nodes")
      .update({ is_visible: !node.is_visible })
      .eq("key", node.key);

    if (updateError) {
      setError(updateError.message);
      return;
    }
    done(
      `${node.title} is now ${node.is_visible ? "hidden from the tree" : "on the tree"}.`,
    );
  }

  async function remove(node: SkillNode) {
    setError(null);
    setBusy(true);
    const { error: deleteError } = await createClient()
      .from("skill_nodes")
      .delete()
      .eq("key", node.key);

    if (deleteError) {
      setBusy(false);
      setError(deleteError.message);
      return;
    }
    done(`${node.title} is off the tree.`);
  }

  return (
    <div>
      {notice && <p className="admin-notice">{notice}</p>}
      {error && (
        <p role="alert" className="admin-error mb-5">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-8">
        {ordered.map((branch) => {
          const branchNodes = byBranch.get(branch.key) ?? [];

          return (
            <section key={branch.key}>
              <header className="skill-branch-head">
                <div>
                  <h3 className="skill-branch-title">{branch.title}</h3>
                  <p className="skill-branch-blurb">
                    {branch.kind === "profession"
                      ? "Profession — nodes here can be gated behind the level you set by hand."
                      : "Training — a plain ladder, gated only by the node below."}
                  </p>
                </div>
                <button
                  type="button"
                  className="admin-button-quiet"
                  onClick={() =>
                    setAdding(adding === branch.key ? null : branch.key)
                  }
                >
                  {adding === branch.key ? "Cancel" : "Add a node"}
                </button>
              </header>

              {adding === branch.key && (
                <div className="mt-4">
                  <NodeForm
                    branch={branch}
                    nodes={branchNodes}
                    onDone={done}
                    onError={setError}
                  />
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2">
                {branchNodes.length === 0 && (
                  <p className="font-serif text-[#8d7a59]">
                    No nodes on this branch yet.
                  </p>
                )}

                {branchNodes.map((node) =>
                  editing === node.key ? (
                    <NodeForm
                      key={node.key}
                      branch={branch}
                      nodes={branchNodes}
                      node={node}
                      onDone={done}
                      onError={setError}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div key={node.key} className="admin-row">
                      <div>
                        <p className="admin-code">
                          Tier {node.tier} · {node.title}
                          {!node.is_visible && (
                            <span className="admin-chip ml-3">Hidden</span>
                          )}
                        </p>
                        <p className="admin-hint">
                          {formatGold(node.cost_gold)}
                          {node.requires_key && ` · after ${node.requires_key}`}
                          {node.requires_profession_level !== null &&
                            ` · needs ${branch.title} ${node.requires_profession_level}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          className="admin-button-quiet"
                          onClick={() => setEditing(node.key)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="admin-button-quiet"
                          onClick={() => toggleVisible(node)}
                        >
                          {node.is_visible ? "Hide" : "Show"}
                        </button>
                        <button
                          type="button"
                          className="admin-button-danger"
                          disabled={busy}
                          onClick={() => remove(node)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ),
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Adding and editing one node
 * ------------------------------------------------------------------ */

function NodeForm({
  branch,
  nodes,
  node,
  onDone,
  onError,
  onCancel,
}: {
  branch: SkillBranch;
  /** The branch's other nodes, for the prerequisite picker. */
  nodes: SkillNode[];
  node?: SkillNode;
  onDone: (message: string) => void;
  onError: (message: string) => void;
  onCancel?: () => void;
}) {
  const nextTier = nodes.reduce((high, n) => Math.max(high, n.tier), 0) + 1;

  const [key, setKey] = useState(node?.key ?? `${branch.key}-${nextTier}`);
  const [title, setTitle] = useState(node?.title ?? "");
  const [blurb, setBlurb] = useState(node?.blurb ?? "");
  const [tier, setTier] = useState(String(node?.tier ?? nextTier));
  const [cost, setCost] = useState(String(node?.cost_gold ?? 0));
  const [requires, setRequires] = useState(node?.requires_key ?? "");
  const [gate, setGate] = useState(
    node?.requires_profession_level ? String(node.requires_profession_level) : "",
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) return onError("A node needs a name.");
    if (!key.trim()) return onError("A node needs a key — it is how the tree refers to it.");

    const tierValue = Number(tier);
    const costValue = Number(cost);
    if (!Number.isInteger(tierValue) || tierValue < 1 || tierValue > 40) {
      return onError("Tier is a whole number from 1 to 40.");
    }
    if (!Number.isInteger(costValue) || costValue < 0) {
      return onError("Cost is a whole number of gold, zero or more.");
    }

    const gateValue = gate.trim() === "" ? null : Number(gate);
    if (
      gateValue !== null &&
      (!Number.isInteger(gateValue) || gateValue < 1 || gateValue > 10)
    ) {
      return onError("A profession gate runs from 1 to 10.");
    }

    const row = {
      key: key.trim(),
      branch: branch.key,
      title: title.trim(),
      blurb: blurb.trim() || null,
      tier: tierValue,
      cost_gold: costValue,
      requires_key: requires || null,
      /* Both halves of the gate, or neither: the table insists on it. */
      requires_profession: gateValue === null ? null : branch.key,
      requires_profession_level: gateValue,
    };

    setBusy(true);
    const supabase = createClient();
    const result = node
      ? await supabase.from("skill_nodes").update(row).eq("key", node.key)
      : await supabase.from("skill_nodes").insert(row);
    setBusy(false);

    if (result.error) return onError(result.error.message);
    onDone(node ? `${row.title} saved.` : `${row.title} added to ${branch.title}.`);
  }

  return (
    <div className="admin-panel admin-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="admin-label">Name</span>
          <input
            className="admin-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Key</span>
          <input
            className="admin-input"
            value={key}
            disabled={Boolean(node)}
            onChange={(event) => setKey(event.target.value)}
          />
          <p className="admin-hint">
            {node
              ? "Fixed once a node exists — requests point at it."
              : "Lower case, no spaces. Other nodes name it as their prerequisite."}
          </p>
        </div>
        <div>
          <span className="admin-label">Tier</span>
          <input
            className="admin-input"
            inputMode="numeric"
            value={tier}
            onChange={(event) => setTier(event.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Cost in gold</span>
          <input
            className="admin-input"
            inputMode="numeric"
            value={cost}
            onChange={(event) => setCost(event.target.value)}
          />
        </div>
        <div>
          <span className="admin-label">Buy this one first</span>
          <select
            className="admin-input"
            value={requires}
            onChange={(event) => setRequires(event.target.value)}
          >
            <option value="">Nothing</option>
            {nodes
              .filter((other) => other.key !== node?.key)
              .map((other) => (
                <option key={other.key} value={other.key}>
                  Tier {other.tier} · {other.title}
                </option>
              ))}
          </select>
        </div>
        {branch.kind === "profession" && (
          <div>
            <span className="admin-label">Needs {branch.title} level</span>
            <select
              className="admin-input"
              value={gate}
              onChange={(event) => setGate(event.target.value)}
            >
              <option value="">No level needed</option>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div>
        <span className="admin-label">What it does</span>
        <input
          className="admin-input"
          value={blurb}
          onChange={(event) => setBlurb(event.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="admin-button"
          disabled={busy}
          onClick={save}
        >
          {busy ? "Saving…" : node ? "Save" : "Add"}
        </button>
        {onCancel && (
          <button type="button" className="admin-button-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
