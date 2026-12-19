"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  buildTree,
  formatDelta,
  formatGold,
  formatWhen,
  indexSkills,
  lockReason,
  nodeState,
  STATE_LABELS,
  type SkillNode,
  type SkillState,
} from "@/lib/skills";

/**
 * The delver's skill tree. Buying goes through a database function, not a
 * table write: a player may ask for a node, and must not be able to grant
 * themselves gold, price a node, or approve their own request. See
 * supabase/migrations/2026-12-19_skill_tree.sql.
 *
 * Every state shown here is checked again in the database, so a tampered
 * button reaches a refusal rather than a purchase.
 */
export function SkillTree({ state }: { state: SkillState }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const index = useMemo(() => indexSkills(state), [state]);
  const tree = useMemo(() => buildTree(state, index), [state, index]);
  const nodesByKey = useMemo(
    () => new Map(state.nodes.map((node) => [node.key, node])),
    [state.nodes],
  );

  const { purse } = state;
  const waiting = [...index.pending.values()];

  async function request(node: SkillNode) {
    setBusy(node.key);
    setError(null);
    const { error: rpcError } = await createClient().rpc("request_skill_node", {
      p_key: node.key,
    });
    setBusy(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    router.refresh();
  }

  async function withdraw(id: string, key: string) {
    setBusy(key);
    setError(null);
    const { error: rpcError } = await createClient().rpc("cancel_skill_request", {
      p_id: id,
    });
    setBusy(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    router.refresh();
  }

  if (tree.length === 0) {
    return (
      <div className="admin-panel text-center">
        <p className="font-serif text-[#b4a382]">
          The tree has no branches yet. Run{" "}
          <span className="text-[#c9a861]">
            supabase/migrations/2026-12-19_skill_tree.sql
          </span>{" "}
          and it will fill in.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* The purse ------------------------------------------------- */}
      <div className="purse">
        <div>
          <span className="purse-label">Gold earned</span>
          <span className="purse-figure">{formatGold(purse.balance)}</span>
        </div>
        <div>
          <span className="purse-label">Promised to requests</span>
          <span className="purse-figure purse-figure-held">
            {formatGold(purse.committed)}
          </span>
        </div>
        <div>
          <span className="purse-label">Free to spend</span>
          <span className="purse-figure purse-figure-free">
            {formatGold(purse.available)}
          </span>
        </div>
      </div>

      <div className="skill-legend">
        <span data-state="owned">Bought</span>
        <span data-state="open">Available now</span>
        <span data-state="pending">With the DM</span>
        <span data-state="short">Not enough gold</span>
        <span data-state="locked">Locked</span>
      </div>

      {waiting.length > 0 && (
        <p className="skill-waiting">
          {waiting.length === 1
            ? "One request is with the DM."
            : `${waiting.length} requests are with the DM.`}{" "}
          That gold stays held until it is approved or refused.
        </p>
      )}

      {error && (
        <p role="alert" className="admin-error mt-4">
          {error}
        </p>
      )}

      {/* The branches ---------------------------------------------- */}
      <div className="mt-10 flex flex-col gap-10">
        {tree.map(({ branch, nodes, level, owned }) => (
          <section key={branch.key}>
            <header className="skill-branch-head">
              <div>
                <h3 className="skill-branch-title">{branch.title}</h3>
                {branch.blurb && <p className="skill-branch-blurb">{branch.blurb}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {level !== null && (
                  <span className="admin-chip" title="Set by the DM, not bought">
                    {branch.title} {level}
                  </span>
                )}
                <span className="skill-branch-count">
                  {owned} of {nodes.length} bought
                </span>
              </div>
            </header>

            <div className="skill-track">
              {nodes.map((node) => {
                const stateOf = nodeState(node, index, purse);
                const pending = index.pending.get(node.key);
                const refused = index.refused.get(node.key);
                const reason = lockReason(node, index, nodesByKey);

                return (
                  <article
                    key={node.key}
                    className="skill-node"
                    data-state={stateOf}
                  >
                    <header className="skill-node-head">
                      <span className="skill-node-tier">Tier {node.tier}</span>
                      <span className="skill-state">{STATE_LABELS[stateOf]}</span>
                    </header>

                    <h4 className="skill-node-title">{node.title}</h4>
                    {node.blurb && <p className="skill-node-blurb">{node.blurb}</p>}

                    <p className="skill-node-cost">{formatGold(node.cost_gold)}</p>

                    {stateOf === "locked" && (
                      <p className="skill-node-reason">{reason ?? "Locked."}</p>
                    )}

                    {stateOf === "short" && (
                      <p className="skill-node-reason">
                        {formatGold(node.cost_gold - purse.available)} more to go.
                      </p>
                    )}

                    {refused && stateOf !== "owned" && stateOf !== "pending" && (
                      <p className="skill-node-refused">
                        Refused{refused.note ? `: ${refused.note}` : ""}
                      </p>
                    )}

                    {stateOf === "open" && (
                      <button
                        type="button"
                        className="skill-node-action"
                        disabled={busy === node.key}
                        onClick={() => request(node)}
                      >
                        {busy === node.key ? "…" : "Ask to buy"}
                      </button>
                    )}

                    {stateOf === "pending" && pending && (
                      <button
                        type="button"
                        className="skill-node-action"
                        disabled={busy === node.key}
                        onClick={() => withdraw(pending.id, node.key)}
                      >
                        {busy === node.key ? "…" : "Withdraw"}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* The ledger ------------------------------------------------- */}
      {state.ledger.length > 0 && (
        <section className="mt-14">
          <h3 className="display-caps mb-4 text-[0.65rem] text-[#9a8a6a]">
            Your purse, line by line
          </h3>
          <div className="admin-panel">
            <ul className="flex flex-col">
              {state.ledger.map((entry) => (
                <li key={entry.id} className="ledger-row">
                  <span className="ledger-when">{formatWhen(entry.created_at)}</span>
                  <span className="ledger-reason">{entry.reason}</span>
                  <span
                    className="ledger-delta"
                    data-spend={entry.delta < 0 ? "true" : "false"}
                  >
                    {formatDelta(entry.delta)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
