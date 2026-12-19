/*
 * The skill tree: branches of nodes a delver buys with session gold, each
 * purchase approved by the DM. Shared by the tree on /delver, the DM's
 * panel and the server reads, so it holds types and pure functions only —
 * no next/headers, so client components can import it.
 *
 * See supabase/migrations/2026-12-19_skill_tree.sql for the rules this
 * mirrors. The database is authoritative: everything here is for drawing
 * the tree and for refusing a click before it travels.
 */

export const BRANCH_KINDS = ["profession", "training"] as const;
export type BranchKind = (typeof BRANCH_KINDS)[number];

export type SkillBranch = {
  key: string;
  title: string;
  kind: BranchKind;
  blurb: string | null;
  sort_order: number;
};

export type SkillNode = {
  key: string;
  branch: string;
  title: string;
  blurb: string | null;
  /** Depth in its branch, 1 at the top. */
  tier: number;
  cost_gold: number;
  /** The node that must be owned first. Null when nothing gates it. */
  requires_key: string | null;
  /** A profession whose DM-set level gates this node. */
  requires_profession: string | null;
  requires_profession_level: number | null;
  is_visible: boolean;
};

export const PURCHASE_STATUSES = ["pending", "approved", "refused"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export type SkillPurchase = {
  id: string;
  node_key: string;
  status: PurchaseStatus;
  cost_gold: number;
  note: string | null;
  requested_at: string;
  decided_at: string | null;
};

/** A profession level, set by the DM by hand. Never bought. */
export type ProfessionLevel = {
  profession: string;
  level: number;
};

/**
 * What a delver can spend. `committed` is the total of requests waiting on
 * the DM: that gold is spoken for, so `available` is what another request
 * may be weighed against.
 */
export type Purse = {
  balance: number;
  committed: number;
  available: number;
};

export const EMPTY_PURSE: Purse = { balance: 0, committed: 0, available: 0 };

export type LedgerEntry = {
  id: string;
  delta: number;
  reason: string;
  created_at: string;
};

export const BRANCH_SELECT = "key, title, kind, blurb, sort_order";
export const NODE_SELECT =
  "key, branch, title, blurb, tier, cost_gold, requires_key, requires_profession, requires_profession_level, is_visible";
export const PURCHASE_SELECT =
  "id, node_key, status, cost_gold, note, requested_at, decided_at";

/** Everything one delver's tree is drawn from. */
export type SkillState = {
  branches: SkillBranch[];
  nodes: SkillNode[];
  purchases: SkillPurchase[];
  professions: ProfessionLevel[];
  purse: Purse;
  ledger: LedgerEntry[];
};

/* ------------------------------------------------------------------ *
 * Node state
 * ------------------------------------------------------------------ */

/**
 * How a node stands for one delver, in the order the tree cares about:
 *
 *   owned      bought and approved
 *   pending    asked for, waiting on the DM
 *   locked     a prerequisite or a profession level is not there yet
 *   short      open, but they cannot cover it
 *   open       open and affordable
 */
export const NODE_STATES = [
  "owned",
  "pending",
  "locked",
  "short",
  "open",
] as const;
export type NodeState = (typeof NODE_STATES)[number];

/** What the badge on a node says, so the five states read at a glance. */
export const STATE_LABELS: Record<NodeState, string> = {
  owned: "Bought",
  pending: "With the DM",
  locked: "Locked",
  short: "Short",
  open: "Available",
};

/** Indexes built once per render, so the tree is not quadratic. */
export type SkillIndex = {
  owned: Set<string>;
  pending: Map<string, SkillPurchase>;
  refused: Map<string, SkillPurchase>;
  levels: Map<string, number>;
  branches: Map<string, SkillBranch>;
};

export function indexSkills(state: SkillState): SkillIndex {
  const owned = new Set<string>();
  const pending = new Map<string, SkillPurchase>();
  const refused = new Map<string, SkillPurchase>();

  for (const purchase of state.purchases) {
    if (purchase.status === "approved") owned.add(purchase.node_key);
    else if (purchase.status === "pending") pending.set(purchase.node_key, purchase);
    else refused.set(purchase.node_key, purchase);
  }

  return {
    owned,
    pending,
    refused,
    levels: new Map(state.professions.map((p) => [p.profession, p.level])),
    branches: new Map(state.branches.map((b) => [b.key, b])),
  };
}

/**
 * A delver's level in a profession. Everyone starts at 1, as 05 Professions
 * in the workbook has it, so no row means 1 rather than nothing — the same
 * default the branch heading shows, and the same one the database uses.
 */
export function professionLevel(index: SkillIndex, profession: string): number {
  return index.levels.get(profession) ?? 1;
}

export function nodeState(
  node: SkillNode,
  index: SkillIndex,
  purse: Purse,
): NodeState {
  if (index.owned.has(node.key)) return "owned";
  if (index.pending.has(node.key)) return "pending";

  if (node.requires_key && !index.owned.has(node.requires_key)) return "locked";

  if (node.requires_profession && node.requires_profession_level !== null) {
    if (professionLevel(index, node.requires_profession) < node.requires_profession_level) {
      return "locked";
    }
  }

  return purse.available >= node.cost_gold ? "open" : "short";
}

/**
 * Why a node is locked, in words a player can act on: the thing to buy
 * first, or the level to ask the DM for. Null when it is not locked.
 */
export function lockReason(
  node: SkillNode,
  index: SkillIndex,
  nodes: Map<string, SkillNode>,
): string | null {
  if (node.requires_key && !index.owned.has(node.requires_key)) {
    const need = nodes.get(node.requires_key);
    return `Needs ${need?.title ?? node.requires_key} first`;
  }

  if (node.requires_profession && node.requires_profession_level !== null) {
    const level = professionLevel(index, node.requires_profession);
    if (level < node.requires_profession_level) {
      const branch = index.branches.get(node.requires_profession);
      const name = branch?.title ?? node.requires_profession;
      return `Needs ${name} ${node.requires_profession_level}. You are ${level}.`;
    }
  }

  return null;
}

/* ------------------------------------------------------------------ *
 * Shaping the tree
 * ------------------------------------------------------------------ */

export type TreeBranch = {
  branch: SkillBranch;
  nodes: SkillNode[];
  /** The DM-set level, for a profession branch. Null for training. */
  level: number | null;
  owned: number;
};

/**
 * Branches in the DM's order, each with its nodes from the top down.
 * Hidden nodes are already filtered out by row level security for a
 * player; an admin sees them, so they are filtered here too.
 */
export function buildTree(state: SkillState, index: SkillIndex): TreeBranch[] {
  const byBranch = new Map<string, SkillNode[]>();
  for (const node of state.nodes) {
    if (!node.is_visible) continue;
    const bucket = byBranch.get(node.branch);
    if (bucket) bucket.push(node);
    else byBranch.set(node.branch, [node]);
  }

  return [...state.branches]
    .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title))
    .map((branch) => {
      const nodes = (byBranch.get(branch.key) ?? []).sort(
        (a, b) => a.tier - b.tier || a.title.localeCompare(b.title),
      );
      return {
        branch,
        nodes,
        level:
          branch.kind === "profession" ? professionLevel(index, branch.key) : null,
        owned: nodes.filter((node) => index.owned.has(node.key)).length,
      };
    })
    .filter((entry) => entry.nodes.length > 0);
}

/* ------------------------------------------------------------------ *
 * Formatting
 * ------------------------------------------------------------------ */

/** "1,500 gp". Thousands separated, because the ladder reaches 54,700. */
export function formatGold(amount: number): string {
  return `${amount.toLocaleString("en-GB")} gp`;
}

/** "+500 gp" / "−900 gp", for a ledger line. */
export function formatDelta(delta: number): string {
  const sign = delta < 0 ? "\u2212" : "+";
  return `${sign}${Math.abs(delta).toLocaleString("en-GB")} gp`;
}

/** "19 Dec" — short enough for a ledger row. */
export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}
