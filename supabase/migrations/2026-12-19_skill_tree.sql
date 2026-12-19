-- The delver's skill tree: branches of nodes a player buys with the gold
-- they earn in a session, each purchase approved by the DM.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. Seeded nodes use `on conflict do nothing`, so editing a
-- cost or a title from the Workshop page survives another run of this file.
--
-- HOW IT HANGS TOGETHER
--   * Gold is a ledger, not a column: every award and every spend is a row,
--     so a balance is always explainable. The DM awards; nothing else adds.
--   * Profession levels are set by the DM by hand. They are not bought and
--     carry no XP economy here; they gate branches of the tree.
--   * A purchase is a request. The player asks, the DM approves or refuses,
--     and only an approval writes the negative ledger row that spends the
--     gold. Costs are frozen at request time so a later edit to a node
--     cannot change the price of a request already in the queue.
--
-- Every write by a player goes through a function, never a table policy:
-- players may ask to buy a node, and must not be able to grant themselves
-- gold, approve their own request, or price a node.

-- ---------------------------------------------------------------------------
-- The shape of the tree
-- ---------------------------------------------------------------------------

/*
 * A branch is a column of the tree: one of the crafting professions, or
 * the class training ladder. `kind` separates the two, because a
 * profession branch has a DM-set level behind it and a training branch
 * does not.
 */
create table if not exists public.skill_branches (
  key        text primary key,
  title      text not null,
  kind       text not null default 'profession'
             check (kind in ('profession', 'training')),
  blurb      text,
  sort_order integer not null default 0
);

comment on table public.skill_branches is
  'Columns of the skill tree. Professions carry a DM-set level; training does not.';

alter table public.skill_branches enable row level security;

/*
 * A node is one purchasable step. `requires_key` chains nodes into a
 * ladder; `requires_profession_level` gates a node behind a level the DM
 * has set by hand. Either may be null, and a node with neither is open to
 * anyone who can pay for it.
 */
create table if not exists public.skill_nodes (
  key                       text primary key,
  branch                    text not null
                            references public.skill_branches (key) on delete cascade,
  title                     text not null,
  blurb                     text,
  /* Depth in its branch: tier 1 sits at the top, and the tree draws in order. */
  tier                      integer not null default 1 check (tier between 1 and 40),
  cost_gold                 integer not null default 0 check (cost_gold >= 0),
  /* The node that must be owned first, if any. */
  requires_key              text references public.skill_nodes (key) on delete set null,
  /* The profession level the DM must have granted first, if any. */
  requires_profession       text references public.skill_branches (key) on delete set null,
  requires_profession_level integer check (
                              requires_profession_level is null
                              or requires_profession_level between 1 and 10
                            ),
  /* DM switch: false keeps a drafted node off the tree. */
  is_visible                boolean not null default true,
  created_at                timestamptz not null default now()
);

comment on table public.skill_nodes is
  'One purchasable step of the skill tree. Readable by members; only admins may write.';
comment on column public.skill_nodes.requires_key is
  'Prerequisite node. Null means nothing has to be bought first.';
comment on column public.skill_nodes.requires_profession_level is
  'Gate: the level the DM must have set on requires_profession before this can be bought.';

create index if not exists skill_nodes_branch_idx on public.skill_nodes (branch, tier);
create index if not exists skill_nodes_visible_idx on public.skill_nodes (is_visible);

alter table public.skill_nodes enable row level security;

-- A node cannot require itself, however the DM edits it.
alter table public.skill_nodes
  drop constraint if exists skill_nodes_no_self_requirement;
alter table public.skill_nodes
  add constraint skill_nodes_no_self_requirement
  check (requires_key is null or requires_key <> key);

-- A profession gate needs both halves or neither.
alter table public.skill_nodes
  drop constraint if exists skill_nodes_gate_complete;
alter table public.skill_nodes
  add constraint skill_nodes_gate_complete check (
    (requires_profession is null and requires_profession_level is null)
    or (requires_profession is not null and requires_profession_level is not null)
  );

-- ---------------------------------------------------------------------------
-- What each delver has
-- ---------------------------------------------------------------------------

/* Profession levels, set by the DM by hand. Not bought, not earned here. */
create table if not exists public.delver_professions (
  user_id    uuid not null references auth.users (id) on delete cascade,
  profession text not null references public.skill_branches (key) on delete cascade,
  level      integer not null default 1 check (level between 1 and 10),
  updated_at timestamptz not null default now(),
  primary key (user_id, profession)
);

comment on table public.delver_professions is
  'Crafting profession levels. The DM sets these; players only read them.';

alter table public.delver_professions enable row level security;

/*
 * Gold in and out. A balance is the sum of the deltas, so there is no
 * stored total to drift: an award is a positive row, an approved purchase
 * a negative one, and a correction is just another row.
 */
create table if not exists public.delver_ledger (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  delta       integer not null,
  reason      text not null,
  /* Set when this row is the cost of an approved purchase. */
  purchase_id uuid,
  /* The admin who wrote it. Null for rows the system wrote. */
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

comment on table public.delver_ledger is
  'Every movement of a delver''s gold. Written only by the functions below.';

create index if not exists delver_ledger_user_idx
  on public.delver_ledger (user_id, created_at desc);

alter table public.delver_ledger enable row level security;

/* A request to buy a node, and what the DM decided about it. */
create table if not exists public.skill_purchases (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  node_key     text not null references public.skill_nodes (key) on delete cascade,
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'refused')),
  /* The price when it was asked for, so a later edit cannot move it. */
  cost_gold    integer not null check (cost_gold >= 0),
  /* The DM's word on a refusal, or a note on an approval. */
  note         text,
  requested_at timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references auth.users (id) on delete set null
);

comment on table public.skill_purchases is
  'A player''s request to buy a node. Only an approval spends the gold.';

create index if not exists skill_purchases_user_idx
  on public.skill_purchases (user_id, status);
create index if not exists skill_purchases_pending_idx
  on public.skill_purchases (status, requested_at);

/*
 * One live request per node: a player cannot queue the same node twice,
 * nor buy it again once it is theirs. A refusal clears the way to ask
 * again, which is why refused rows are left out.
 */
create unique index if not exists skill_purchases_one_live_idx
  on public.skill_purchases (user_id, node_key)
  where status in ('pending', 'approved');

alter table public.skill_purchases enable row level security;

-- ---------------------------------------------------------------------------
-- Who may read what
-- ---------------------------------------------------------------------------

-- The tree itself is common knowledge among the party.
drop policy if exists "Branches are visible to members" on public.skill_branches;
create policy "Branches are visible to members"
  on public.skill_branches for select to authenticated using (true);

drop policy if exists "Nodes are visible to members" on public.skill_nodes;
create policy "Nodes are visible to members"
  on public.skill_nodes for select to authenticated
  using (is_visible or public.is_admin());

-- Craft levels are public to the party, the way character names are: a
-- party deciding who smiths the armour needs to know who can.
drop policy if exists "Profession levels are visible to members" on public.delver_professions;
create policy "Profession levels are visible to members"
  on public.delver_professions for select to authenticated using (true);

-- Money and requests are private. Your own, or the DM's view of everyone.
drop policy if exists "A delver reads their own ledger" on public.delver_ledger;
create policy "A delver reads their own ledger"
  on public.delver_ledger for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "A delver reads their own requests" on public.skill_purchases;
create policy "A delver reads their own requests"
  on public.skill_purchases for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Admins shape the tree from the Workshop page.
drop policy if exists "Admins write branches" on public.skill_branches;
create policy "Admins write branches"
  on public.skill_branches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins write nodes" on public.skill_nodes;
create policy "Admins write nodes"
  on public.skill_nodes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

/*
 * Deliberately no write policies on delver_professions, delver_ledger or
 * skill_purchases. Every write goes through a function below, so the rules
 * about affordability, gates and who decides live in one place.
 */

-- ---------------------------------------------------------------------------
-- Gold
-- ---------------------------------------------------------------------------

/*
 * What a delver has, and what they have already promised to pending
 * requests. `available` is what a new request may be measured against:
 * two pending requests cannot both lean on the same coin.
 */
create or replace function public.delver_gold(p_user uuid default null)
returns table (balance integer, committed integer, available integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  if v_user <> auth.uid() and not public.is_admin() then
    raise exception 'that is not your purse';
  end if;

  select
    coalesce((select sum(delta) from public.delver_ledger where user_id = v_user), 0),
    coalesce((select sum(cost_gold) from public.skill_purchases
               where user_id = v_user and status = 'pending'), 0)
    into balance, committed;

  available := balance - committed;
  return next;
end;
$$;

revoke all on function public.delver_gold(uuid) from public;
grant execute on function public.delver_gold(uuid) to authenticated;

/*
 * The DM pays out after a session. A negative delta is a correction —
 * a fine, a mistake put right — and is allowed to take a purse below
 * zero only as far as the DM types it, which is their call to make.
 */
create or replace function public.award_gold(
  p_user   uuid,
  p_delta  integer,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance integer;
begin
  if not public.is_admin() then
    raise exception 'only the DM awards gold';
  end if;

  if p_delta = 0 then
    raise exception 'nothing to award';
  end if;

  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say what it is for';
  end if;

  insert into public.delver_ledger (user_id, delta, reason, created_by)
  values (p_user, p_delta, trim(p_reason), auth.uid());

  select coalesce(sum(delta), 0) into v_balance
    from public.delver_ledger where user_id = p_user;

  return v_balance;
end;
$$;

revoke all on function public.award_gold(uuid, integer, text) from public;
grant execute on function public.award_gold(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Profession levels
-- ---------------------------------------------------------------------------

create or replace function public.set_profession_level(
  p_user       uuid,
  p_profession text,
  p_level      integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'only the DM sets profession levels';
  end if;

  if not exists (
    select 1 from public.skill_branches
     where key = p_profession and kind = 'profession'
  ) then
    raise exception 'no profession called %', p_profession;
  end if;

  if p_level is null or p_level < 1 or p_level > 10 then
    raise exception 'a profession level runs from 1 to 10';
  end if;

  insert into public.delver_professions (user_id, profession, level, updated_at)
  values (p_user, p_profession, p_level, now())
  on conflict (user_id, profession)
  do update set level = excluded.level, updated_at = now();

  return p_level;
end;
$$;

revoke all on function public.set_profession_level(uuid, text, integer) from public;
grant execute on function public.set_profession_level(uuid, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Buying a node
-- ---------------------------------------------------------------------------

/*
 * Whether a node is open to a delver: its prerequisite bought, and the
 * DM-set profession level high enough. Says nothing about affordability,
 * which is checked against the purse at the moment of asking.
 */
create or replace function public.skill_node_unlocked(p_user uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    case
      when n.requires_key is not null and not exists (
        select 1 from public.skill_purchases p
         where p.user_id = p_user
           and p.node_key = n.requires_key
           and p.status = 'approved'
      ) then false
      /* No row means level 1, the level 05 Professions starts everyone on. */
      when n.requires_profession is not null and coalesce((
        select d.level from public.delver_professions d
         where d.user_id = p_user and d.profession = n.requires_profession
      ), 1) < n.requires_profession_level then false
      else true
    end
    from public.skill_nodes n
   where n.key = p_key;
$$;

revoke all on function public.skill_node_unlocked(uuid, text) from public;
grant execute on function public.skill_node_unlocked(uuid, text) to authenticated;

/*
 * A player asks to buy a node. Nothing is spent here: the request waits
 * for the DM. The cost is copied onto the request so that repricing the
 * node later cannot change what was agreed.
 */
create or replace function public.request_skill_node(p_key text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_node public.skill_nodes%rowtype;
  v_available integer;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  select * into v_node from public.skill_nodes
   where key = p_key and is_visible;

  if not found then
    raise exception 'no such node on the tree';
  end if;

  if exists (
    select 1 from public.skill_purchases
     where user_id = auth.uid() and node_key = p_key and status = 'approved'
  ) then
    raise exception 'you already have that one';
  end if;

  if exists (
    select 1 from public.skill_purchases
     where user_id = auth.uid() and node_key = p_key and status = 'pending'
  ) then
    raise exception 'that request is already with the DM';
  end if;

  if not public.skill_node_unlocked(auth.uid(), p_key) then
    raise exception 'that one is still locked';
  end if;

  select available into v_available from public.delver_gold(auth.uid());

  if v_available < v_node.cost_gold then
    raise exception 'that costs % gp and you have % gp uncommitted',
      v_node.cost_gold, v_available;
  end if;

  insert into public.skill_purchases (user_id, node_key, cost_gold)
  values (auth.uid(), p_key, v_node.cost_gold)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.request_skill_node(text) from public;
grant execute on function public.request_skill_node(text) to authenticated;

/* A player may withdraw their own request while it is still pending. */
create or replace function public.cancel_skill_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  delete from public.skill_purchases
   where id = p_id and user_id = auth.uid() and status = 'pending';

  if not found then
    raise exception 'no pending request of yours with that id';
  end if;
end;
$$;

revoke all on function public.cancel_skill_request(uuid) from public;
grant execute on function public.cancel_skill_request(uuid) to authenticated;

/*
 * The DM's decision. Approving spends the gold in the same transaction as
 * the status change, so a balance can never show a node bought without
 * the coin leaving, or the other way round. Affordability is checked
 * again here: the purse may have changed since the request went in.
 */
create or replace function public.decide_skill_purchase(
  p_id      uuid,
  p_approve boolean,
  p_note    text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_purchase public.skill_purchases%rowtype;
  v_title text;
  v_balance integer;
begin
  if not public.is_admin() then
    raise exception 'only the DM decides a purchase';
  end if;

  select * into v_purchase from public.skill_purchases
   where id = p_id for update;

  if not found then
    raise exception 'no such request';
  end if;

  if v_purchase.status <> 'pending' then
    raise exception 'that request was already %', v_purchase.status;
  end if;

  if not p_approve then
    update public.skill_purchases
       set status = 'refused',
           note = nullif(trim(coalesce(p_note, '')), ''),
           decided_at = now(),
           decided_by = auth.uid()
     where id = p_id;
    return 'refused';
  end if;

  /* The purse as it stands now, not as it stood when they asked. Each
     approval writes its negative row before the next one is weighed, so
     two approvals in a row cannot together overdraw it. */
  select coalesce((select sum(delta) from public.delver_ledger
                    where user_id = v_purchase.user_id), 0)
    into v_balance;

  if v_balance < v_purchase.cost_gold then
    raise exception 'they have % gp and that costs % gp',
      v_balance, v_purchase.cost_gold;
  end if;

  select title into v_title from public.skill_nodes where key = v_purchase.node_key;

  update public.skill_purchases
     set status = 'approved',
         note = nullif(trim(coalesce(p_note, '')), ''),
         decided_at = now(),
         decided_by = auth.uid()
   where id = p_id;

  insert into public.delver_ledger (user_id, delta, reason, purchase_id, created_by)
  values (
    v_purchase.user_id,
    -v_purchase.cost_gold,
    'Training: ' || coalesce(v_title, v_purchase.node_key),
    v_purchase.id,
    auth.uid()
  );

  return 'approved';
end;
$$;

revoke all on function public.decide_skill_purchase(uuid, boolean, text) from public;
grant execute on function public.decide_skill_purchase(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The DM's view
-- ---------------------------------------------------------------------------

/*
 * Every delver with their purse and their standing, for the Workshop
 * page. Addresses come from auth.users, which no policy can reach, so
 * this runs as the owner and checks is_admin() itself.
 */
create or replace function public.admin_delvers()
returns table (
  user_id        uuid,
  email          text,
  character_name text,
  balance        integer,
  committed      integer,
  nodes_owned    integer,
  pending        integer
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
  select
    u.id,
    u.email::text,
    nullif(trim(c.name), ''),
    coalesce((select sum(l.delta)::integer from public.delver_ledger l
               where l.user_id = u.id), 0),
    coalesce((select sum(p.cost_gold)::integer from public.skill_purchases p
               where p.user_id = u.id and p.status = 'pending'), 0),
    (select count(*)::integer from public.skill_purchases p
      where p.user_id = u.id and p.status = 'approved'),
    (select count(*)::integer from public.skill_purchases p
      where p.user_id = u.id and p.status = 'pending')
    from auth.users u
    left join public.characters c on c.user_id = u.id
   order by coalesce(nullif(trim(c.name), ''), u.email::text);
end;
$$;

revoke all on function public.admin_delvers() from public;
grant execute on function public.admin_delvers() to authenticated;

/* The queue of requests waiting on a decision, newest last. */
create or replace function public.admin_skill_requests()
returns table (
  id             uuid,
  user_id        uuid,
  delver         text,
  node_key       text,
  node_title     text,
  branch_title   text,
  cost_gold      integer,
  balance        integer,
  requested_at   timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
  select
    p.id,
    p.user_id,
    coalesce(nullif(trim(c.name), ''), split_part(u.email, '@', 1)),
    p.node_key,
    n.title,
    b.title,
    p.cost_gold,
    coalesce((select sum(l.delta)::integer from public.delver_ledger l
               where l.user_id = p.user_id), 0),
    p.requested_at
    from public.skill_purchases p
    join public.skill_nodes n on n.key = p.node_key
    join public.skill_branches b on b.key = n.branch
    join auth.users u on u.id = p.user_id
    left join public.characters c on c.user_id = p.user_id
   where p.status = 'pending'
   order by p.requested_at;
end;
$$;

revoke all on function public.admin_skill_requests() from public;
grant execute on function public.admin_skill_requests() to authenticated;

-- ---------------------------------------------------------------------------
-- Seed: the branches and nodes from the campaign workbook
--
-- `do nothing` on conflict, so edits made from the Workshop page survive a
-- re-run. To reset a node to the seed, delete its row and run this again.
-- ---------------------------------------------------------------------------

insert into public.skill_branches (key, title, kind, blurb, sort_order) values
  ('class-training',  'Class Training',  'training',
   'Levels bought with gold, not won from monsters. 01 Rules: characters purchase class training with gold.', 10),
  ('smithing',        'Smithing',        'profession', 'Forge work: weapons, armour, ingots.', 20),
  ('leatherworking',  'Leatherworking',  'profession', 'Hides, light armour, straps and packs.', 30),
  ('woodworking',     'Woodworking',     'profession', 'Hafts, bows, frames, fittings.', 40),
  ('alchemy',         'Alchemy',         'profession', 'Reagents, draughts, reactive compounds.', 50),
  ('enchanting',      'Enchanting',      'profession', 'Bindings laid into finished work.', 60),
  ('jewelcrafting',   'Jewelcrafting',   'profession', 'Cuts, settings, focus stones.', 70)
on conflict (key) do nothing;

/*
 * The class training ladder, priced from 02 Level Systems. Each level
 * requires the one below it, so the branch is a single chain from 2 to 20.
 */
insert into public.skill_nodes
  (key, branch, title, blurb, tier, cost_gold, requires_key)
select
  'class-' || lv.level,
  'class-training',
  'Level ' || lv.level,
  'Training to reach character level ' || lv.level || '.',
  lv.level - 1,
  lv.cost,
  case when lv.level > 2 then 'class-' || (lv.level - 1) end
  from (values
    (2, 100), (3, 250), (4, 500), (5, 900), (6, 1500), (7, 2400),
    (8, 3600), (9, 5200), (10, 7200), (11, 9700), (12, 12700),
    (13, 16200), (14, 20200), (15, 24700), (16, 29700), (17, 35200),
    (18, 41200), (19, 47700), (20, 54700)
  ) as lv(level, cost)
on conflict (key) do nothing;

/*
 * Three example perks per profession, gated behind the profession level
 * the DM sets by hand. These are placeholders with plain names: rename
 * them, reprice them, or delete them from the Workshop page and put the
 * campaign's own perks in their place.
 */
insert into public.skill_nodes
  (key, branch, title, blurb, tier, cost_gold,
   requires_key, requires_profession, requires_profession_level)
select
  b.key || '-' || step.n,
  b.key,
  step.title,
  step.blurb,
  step.n,
  step.cost,
  case when step.n > 1 then b.key || '-' || (step.n - 1) end,
  b.key,
  step.gate
  from public.skill_branches b
  cross join (values
    (1, 'Apprentice''s Eye',
        'Placeholder perk. Rename or reprice it from the Workshop page.', 150, 2),
    (2, 'Steady Hand',
        'Placeholder perk. Rename or reprice it from the Workshop page.', 400, 5),
    (3, 'Master''s Mark',
        'Placeholder perk. Rename or reprice it from the Workshop page.', 900, 8)
  ) as step(n, title, blurb, cost, gate)
 where b.kind = 'profession'
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Check afterwards
--
--   select b.title, count(n.key)
--     from public.skill_branches b
--     left join public.skill_nodes n on n.branch = b.key
--    group by b.title order by b.title;
--
-- Give a delver something to spend, then look at /delver as them:
--
--   select public.award_gold(
--     (select id from auth.users where email = 'player@example.com'),
--     500, 'Session 1 payout');
-- ---------------------------------------------------------------------------
