import { createClient } from "@/lib/supabase/server";
import {
  BRANCH_SELECT,
  EMPTY_PURSE,
  NODE_SELECT,
  PURCHASE_SELECT,
  type LedgerEntry,
  type ProfessionLevel,
  type Purse,
  type SkillBranch,
  type SkillNode,
  type SkillPurchase,
  type SkillState,
} from "@/lib/skills";

/*
 * Server-only half of the skill tree. Apart from skills.ts because that
 * module is imported by client components for its types and its state
 * machine, and next/headers cannot be pulled into a client bundle.
 *
 * Nothing here filters by account: row level security already returns the
 * reader's own purchases and ledger and nobody else's. The one exception
 * is the two admin_* functions, which check is_admin() in the database.
 */

const EMPTY: SkillState = {
  branches: [],
  nodes: [],
  purchases: [],
  professions: [],
  purse: EMPTY_PURSE,
  ledger: [],
};

/**
 * Everything the signed-in delver's tree is drawn from, in one trip.
 *
 * Returns the empty state when the tables are not there yet, so a site
 * deployed before the migration has been run shows an empty tree rather
 * than an error page.
 */
export async function getMySkills(): Promise<SkillState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const [branches, nodes, purchases, professions, purse, ledger] =
    await Promise.all([
      supabase.from("skill_branches").select(BRANCH_SELECT),
      supabase.from("skill_nodes").select(NODE_SELECT),
      supabase.from("skill_purchases").select(PURCHASE_SELECT),
      supabase.from("delver_professions").select("profession, level").eq("user_id", user.id),
      supabase.rpc("delver_gold"),
      supabase
        .from("delver_ledger")
        .select("id, delta, reason, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

  return {
    branches: (branches.data ?? []) as SkillBranch[],
    nodes: (nodes.data ?? []) as SkillNode[],
    purchases: (purchases.data ?? []) as SkillPurchase[],
    professions: (professions.data ?? []) as ProfessionLevel[],
    purse: readPurse(purse.data),
    ledger: (ledger.data ?? []) as LedgerEntry[],
  };
}

/**
 * delver_gold() returns one row of three totals. Supabase hands a
 * set-returning function back as an array, so this takes the first row
 * and falls back to an empty purse when the function is not there.
 */
function readPurse(data: unknown): Purse {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return EMPTY_PURSE;

  const purse = row as Partial<Purse>;
  return {
    balance: purse.balance ?? 0,
    committed: purse.committed ?? 0,
    available: purse.available ?? 0,
  };
}

/* ------------------------------------------------------------------ *
 * The DM's side
 * ------------------------------------------------------------------ */

/** One account, as the Workshop page lists it. */
export type AdminDelver = {
  user_id: string;
  email: string;
  character_name: string | null;
  balance: number;
  committed: number;
  nodes_owned: number;
  pending: number;
};

/** One request waiting on a decision. */
export type AdminRequest = {
  id: string;
  user_id: string;
  delver: string;
  node_key: string;
  node_title: string;
  branch_title: string;
  cost_gold: number;
  /** What they hold right now, so the DM can see if it still covers it. */
  balance: number;
  requested_at: string;
};

export type AdminSkillState = {
  delvers: AdminDelver[];
  requests: AdminRequest[];
  branches: SkillBranch[];
  nodes: SkillNode[];
  /** Every delver's profession levels, keyed by account then profession. */
  levels: Record<string, Record<string, number>>;
};

/** Every delver, every pending request and the tree, for the DM's panel. */
export async function getAdminSkills(): Promise<AdminSkillState> {
  const supabase = await createClient();

  const [delvers, requests, branches, nodes, levels] = await Promise.all([
    supabase.rpc("admin_delvers"),
    supabase.rpc("admin_skill_requests"),
    supabase.from("skill_branches").select(BRANCH_SELECT),
    supabase.from("skill_nodes").select(NODE_SELECT),
    supabase.from("delver_professions").select("user_id, profession, level"),
  ]);

  const byDelver: Record<string, Record<string, number>> = {};
  for (const row of (levels.data ?? []) as {
    user_id: string;
    profession: string;
    level: number;
  }[]) {
    (byDelver[row.user_id] ??= {})[row.profession] = row.level;
  }

  return {
    delvers: (delvers.data ?? []) as AdminDelver[],
    requests: (requests.data ?? []) as AdminRequest[],
    branches: (branches.data ?? []) as SkillBranch[],
    nodes: (nodes.data ?? []) as SkillNode[],
    levels: byDelver,
  };
}
