"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { OUTCOMES, OUTCOME_LABELS, formatDate, type Outcome } from "@/lib/job-log";
import { formatGold, type SkillBranch } from "@/lib/skills";
import type { AdminLogEntry } from "@/lib/job-log-server";
import type { AdminDelver, AdminRequest } from "@/lib/skills-server";

/** The postings the pickers offer: enough of a job to name it. */
export type PickableJob = { id: string; code: string; title: string };

/**
 * The DM's side of a delver: the queue of requests to approve, the payout
 * after a session, the profession levels they keep by hand, and the
 * service record of what each player has been on.
 *
 * Every write goes through a database function that checks is_admin()
 * itself, so this panel holds no authority of its own — an account that
 * is not an admin gets a refusal from Postgres, not a hidden button.
 */
export function DelverAdmin({
  delvers,
  requests,
  branches,
  levels,
  jobs,
  log,
}: {
  delvers: AdminDelver[];
  requests: AdminRequest[];
  branches: SkillBranch[];
  /** Account id to profession key to level. */
  levels: Record<string, Record<string, number>>;
  /** Every posting, for the payout and record pickers. */
  jobs: PickableJob[];
  /** Every line of every record, newest first. */
  log: AdminLogEntry[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The request whose refusal note is being typed, and the note itself. */
  const [refusing, setRefusing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const professions = branches.filter((branch) => branch.kind === "profession");

  function done(message: string) {
    setBusy(null);
    setNotice(message);
    setError(null);
    router.refresh();
  }

  function failed(message: string) {
    setBusy(null);
    setNotice(null);
    setError(message);
  }

  async function decide(request: AdminRequest, approve: boolean) {
    setBusy(request.id);
    const { error: rpcError } = await createClient().rpc("decide_skill_purchase", {
      p_id: request.id,
      p_approve: approve,
      p_note: approve ? null : note.trim() || null,
    });

    if (rpcError) return failed(rpcError.message);

    setRefusing(null);
    setNote("");
    done(
      approve
        ? `${request.delver} bought ${request.node_title} for ${formatGold(request.cost_gold)}.`
        : `${request.delver}'s request for ${request.node_title} was refused.`,
    );
  }

  return (
    <div className="flex flex-col gap-10">
      {notice && <p className="admin-notice mb-0">{notice}</p>}
      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}

      {/* Waiting on a decision ------------------------------------- */}
      <section>
        <h3 className="admin-heading">
          Requests waiting
          {requests.length > 0 && (
            <span className="admin-chip ml-3 align-middle">{requests.length}</span>
          )}
        </h3>

        {requests.length === 0 ? (
          <p className="font-serif text-[#8d7a59]">
            Nothing waiting. Requests appear here the moment a delver asks.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {requests.map((request) => {
              const covered = request.balance >= request.cost_gold;
              return (
                <div key={request.id} className="admin-row">
                  <div>
                    <p className="admin-code">{request.delver}</p>
                    <p className="font-serif text-[#c4ab7e]">
                      {request.branch_title} · {request.node_title}
                    </p>
                    <p className="admin-hint">
                      {formatGold(request.cost_gold)} — they hold{" "}
                      {formatGold(request.balance)}
                      {covered ? "" : " · not enough to cover it"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {refusing === request.id ? (
                      <>
                        <input
                          className="admin-input admin-input-md"
                          placeholder="Why, if you want to say"
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                        />
                        <button
                          type="button"
                          className="admin-button-danger"
                          disabled={busy === request.id}
                          onClick={() => decide(request, false)}
                        >
                          Refuse
                        </button>
                        <button
                          type="button"
                          className="admin-button-quiet"
                          onClick={() => {
                            setRefusing(null);
                            setNote("");
                          }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="admin-button"
                          disabled={busy === request.id || !covered}
                          title={
                            covered ? undefined : "Their purse does not cover it"
                          }
                          onClick={() => decide(request, true)}
                        >
                          {busy === request.id ? "…" : "Approve"}
                        </button>
                        <button
                          type="button"
                          className="admin-button-quiet"
                          onClick={() => setRefusing(request.id)}
                        >
                          Refuse
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* The delvers ---------------------------------------------- */}
      <section>
        <h3 className="admin-heading">Delvers</h3>

        <div className="flex flex-col gap-3">
          {delvers.map((delver) => (
            <div key={delver.user_id} className="flex flex-col gap-3">
              <div className="admin-row">
                <div>
                  <p className="admin-code">
                    {delver.character_name ?? delver.email.split("@")[0]}
                  </p>
                  <p className="admin-hint">{delver.email}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-serif text-[#e9d4a6]">
                    {formatGold(delver.balance)}
                  </span>
                  {delver.committed > 0 && (
                    <span className="admin-chip">
                      {formatGold(delver.committed)} held
                    </span>
                  )}
                  <span className="admin-hint">
                    {delver.nodes_owned} bought
                  </span>
                  <button
                    type="button"
                    className="admin-button-quiet"
                    onClick={() =>
                      setOpen(open === delver.user_id ? null : delver.user_id)
                    }
                  >
                    {open === delver.user_id ? "Close" : "Gold & levels"}
                  </button>
                </div>
              </div>

              {open === delver.user_id && (
                <DelverControls
                  delver={delver}
                  professions={professions}
                  levels={levels[delver.user_id] ?? {}}
                  jobs={jobs}
                  log={log.filter((line) => line.user_id === delver.user_id)}
                  onDone={done}
                  onError={failed}
                />
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * One delver's payout and profession levels
 * ------------------------------------------------------------------ */

function DelverControls({
  delver,
  professions,
  levels,
  jobs,
  log,
  onDone,
  onError,
}: {
  delver: AdminDelver;
  professions: SkillBranch[];
  levels: Record<string, number>;
  jobs: PickableJob[];
  log: AdminLogEntry[];
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  /** The posting a payout is for, when it is for one. */
  const [payoutJob, setPayoutJob] = useState("");
  const [busy, setBusy] = useState(false);

  const name = delver.character_name ?? delver.email.split("@")[0];

  async function award() {
    const delta = Number(amount.trim());
    if (!Number.isInteger(delta) || delta === 0) {
      onError("A whole number of gold, and not zero.");
      return;
    }
    if (!reason.trim()) {
      onError("Say what the gold is for — it goes on their ledger.");
      return;
    }

    setBusy(true);
    const { error } = await createClient().rpc("award_gold", {
      p_user: delver.user_id,
      p_delta: delta,
      p_reason: reason.trim(),
      p_job_id: payoutJob || null,
    });
    setBusy(false);

    if (error) return onError(error.message);

    setAmount("");
    setReason("");
    setPayoutJob("");
    onDone(
      delta > 0
        ? `${name} was paid ${formatGold(delta)}.`
        : `${formatGold(Math.abs(delta))} taken off ${name}'s purse.`,
    );
  }

  async function setLevel(profession: SkillBranch, level: number) {
    setBusy(true);
    const { error } = await createClient().rpc("set_profession_level", {
      p_user: delver.user_id,
      p_profession: profession.key,
      p_level: level,
    });
    setBusy(false);

    if (error) return onError(error.message);
    onDone(`${name} is ${profession.title} ${level}.`);
  }

  /* A line's outcome, and the note beside it. */
  async function saveLine(line: AdminLogEntry, outcome: string, note: string) {
    setBusy(true);
    const { error } = await createClient()
      .from("job_log")
      .update({ outcome, note: note.trim() || null })
      .eq("id", line.id);
    setBusy(false);

    if (error) return onError(error.message);
    onDone(`${name}'s line for ${line.job_code} saved.`);
  }

  async function removeLine(line: AdminLogEntry) {
    setBusy(true);
    const { error } = await createClient()
      .from("job_log")
      .delete()
      .eq("id", line.id);
    setBusy(false);

    if (error) return onError(error.message);
    onDone(`${line.job_code} taken off ${name}'s record.`);
  }

  /* For the job that never went on the board, or the player who joined late. */
  async function addLine(jobId: string) {
    setBusy(true);
    const { error } = await createClient().rpc("add_job_log", {
      p_user: delver.user_id,
      p_job_id: jobId,
      p_outcome: "returned",
    });
    setBusy(false);

    if (error) return onError(error.message);
    onDone(`Added to ${name}'s record.`);
  }

  return (
    <div className="admin-panel ml-0 flex flex-col gap-6 sm:ml-8">
      <div>
        <h4 className="admin-label">Pay out</h4>
        <div className="flex flex-wrap items-start gap-3">
          <input
            className="admin-input admin-input-sm"
            inputMode="numeric"
            placeholder="500"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <input
            className="admin-input admin-input-md"
            placeholder="Session 4 payout"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <select
            className="admin-input admin-input-md"
            value={payoutJob}
            onChange={(event) => {
              const id = event.target.value;
              setPayoutJob(id);
              /* Name the job for them, but leave it theirs to reword. */
              const job = jobs.find((entry) => entry.id === id);
              if (job && !reason.trim()) setReason(`${job.code} — ${job.title}`);
            }}
          >
            <option value="">Not for a job</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.code} · {job.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="admin-button"
            disabled={busy}
            onClick={award}
          >
            {busy ? "…" : "Award"}
          </button>
        </div>
        <p className="admin-hint">
          A negative figure takes gold back off them. Naming a job puts the
          payout on that line of their record; the reason is what they read
          on their own ledger either way.
        </p>
      </div>

      <div>
        <h4 className="admin-label">Profession levels</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {professions.map((profession) => (
            <label key={profession.key} className="flex items-center gap-3">
              <span className="w-32 font-serif text-sm text-[#c4ab7e]">
                {profession.title}
              </span>
              <select
                className="admin-input admin-input-xs"
                value={levels[profession.key] ?? 1}
                disabled={busy}
                onChange={(event) =>
                  setLevel(profession, Number(event.target.value))
                }
              >
                {Array.from({ length: 10 }, (_, i) => i + 1).map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p className="admin-hint">
          These are yours to keep by hand — they are not bought and carry no
          XP here. They open the gated nodes on {name}&rsquo;s tree.
        </p>
      </div>

      <div>
        <h4 className="admin-label">Service record</h4>

        {log.length === 0 ? (
          <p className="font-serif text-[#8d7a59]">
            Nothing yet. Marking a posting completed writes a line for
            everyone who was signed up to it.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {log.map((line) => (
              <LogLine
                key={line.id}
                line={line}
                busy={busy}
                onSave={saveLine}
                onRemove={removeLine}
              />
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select
            className="admin-input admin-input-md"
            value=""
            disabled={busy}
            onChange={(event) => event.target.value && addLine(event.target.value)}
          >
            <option value="">Add a job to the record…</option>
            {jobs
              .filter((job) => !log.some((line) => line.job_id === job.id))
              .map((job) => (
                <option key={job.id} value={job.id}>
                  {job.code} · {job.title}
                </option>
              ))}
          </select>
          <p className="admin-hint mt-0">
            For a job that never reached the board, or a player who joined
            halfway through.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * One line of a record
 * ------------------------------------------------------------------ */

function LogLine({
  line,
  busy,
  onSave,
  onRemove,
}: {
  line: AdminLogEntry;
  busy: boolean;
  onSave: (line: AdminLogEntry, outcome: string, note: string) => void;
  onRemove: (line: AdminLogEntry) => void;
}) {
  const [outcome, setOutcome] = useState(line.outcome);
  const [note, setNote] = useState(line.note ?? "");

  const changed = outcome !== line.outcome || note !== (line.note ?? "");

  return (
    <div className="admin-row">
      <div>
        <p className="admin-code">
          {line.job_code} · {line.job_title}
        </p>
        <p className="admin-hint">
          {formatDate(line.happened_at)}
          {line.paid > 0 && ` · paid ${formatGold(line.paid)}`}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          className="admin-input admin-input-sm"
          value={outcome}
          disabled={busy}
          onChange={(event) => setOutcome(event.target.value)}
        >
          {OUTCOMES.map((value: Outcome) => (
            <option key={value} value={value}>
              {OUTCOME_LABELS[value]}
            </option>
          ))}
        </select>
        <input
          className="admin-input admin-input-md"
          placeholder="How it went for them"
          value={note}
          disabled={busy}
          onChange={(event) => setNote(event.target.value)}
        />
        <button
          type="button"
          className="admin-button"
          disabled={busy || !changed}
          onClick={() => onSave(line, outcome, note)}
        >
          Save
        </button>
        <button
          type="button"
          className="admin-button-danger"
          disabled={busy}
          onClick={() => onRemove(line)}
        >
          Remove
        </button>
      </div>
    </div>
  );
}
