"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BLANK_DRAFT,
  JobForm,
  draftFromJob,
  draftToRow,
  type Draft,
} from "@/components/admin/JobForm";
import { createClient } from "@/lib/supabase/client";
import { formatPartySize, type Job } from "@/lib/jobs";
import { formatRing } from "@/data/rings";

type Editing = { kind: "none" } | { kind: "new" } | { kind: "edit"; id: string };

export function JobAdmin({
  initialJobs,
  parties,
}: {
  initialJobs: Job[];
  parties: Record<string, string[]>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>({ kind: "none" });
  const [draft, setDraft] = useState<Draft>(BLANK_DRAFT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const close = () => {
    setEditing({ kind: "none" });
    setError(null);
  };

  const done = (message: string) => {
    setBusy(false);
    close();
    setNotice(message);
    router.refresh();
  };

  async function save() {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const row = draftToRow(draft);

    const result =
      editing.kind === "edit"
        ? await supabase.from("jobs").update(row).eq("id", editing.id)
        : await supabase.from("jobs").insert(row);

    if (result.error) {
      setError(describe(result.error.message));
      setBusy(false);
      return;
    }
    done(editing.kind === "edit" ? `${row.code} saved.` : `${row.code} posted.`);
  }

  async function toggleVisible(job: Job) {
    setError(null);
    const { error: updateError } = await createClient()
      .from("jobs")
      .update({ is_visible: !job.is_visible })
      .eq("id", job.id);

    if (updateError) {
      setError(describe(updateError.message));
      return;
    }
    setNotice(
      `${job.code} is now ${job.is_visible ? "hidden" : "on the board"}.`,
    );
    router.refresh();
  }

  async function remove(job: Job) {
    const ok = window.confirm(
      `Delete ${job.code} — ${job.title}?\n\nThis cannot be undone. To take it off the board but keep the record, set its status to completed instead.`,
    );
    if (!ok) return;

    setBusy(true);
    setError(null);
    const { error: deleteError } = await createClient()
      .from("jobs")
      .delete()
      .eq("id", job.id);

    if (deleteError) {
      setError(describe(deleteError.message));
      setBusy(false);
      return;
    }
    done(`${job.code} deleted.`);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <p className="font-serif text-[#9a8a6a]">
          {initialJobs.length} posting{initialJobs.length === 1 ? "" : "s"},
          hidden and completed included.
        </p>
        {editing.kind === "none" && (
          <button
            type="button"
            className="admin-button"
            onClick={() => {
              setDraft(BLANK_DRAFT);
              setEditing({ kind: "new" });
              setNotice(null);
            }}
          >
            New posting
          </button>
        )}
      </div>

      {notice && <p className="admin-notice">{notice}</p>}
      {error && editing.kind === "none" && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}

      {editing.kind !== "none" && (
        <section className="admin-panel mb-8">
          <h2 className="admin-heading">
            {editing.kind === "new" ? "New posting" : "Edit posting"}
          </h2>
          {error && (
            <p role="alert" className="admin-error">
              {error}
            </p>
          )}
          <JobForm
            draft={draft}
            onChange={setDraft}
            onSubmit={save}
            onCancel={close}
            busy={busy}
            submitLabel={editing.kind === "new" ? "Post it" : "Save changes"}
          />
        </section>
      )}

      <ul className="space-y-3">
        {initialJobs.map((job) => (
          <li key={job.id} className="admin-row">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <span className="admin-code">{job.code}</span>
                <span className="font-serif text-lg text-[#e9d4a6]">
                  {job.title}
                </span>
                {!job.is_visible && <span className="admin-chip">hidden</span>}
                {job.status !== "open" && (
                  <span className="admin-chip">{job.status}</span>
                )}
                {parties[job.code]?.length ? (
                  <span className="admin-chip">
                    {parties[job.code].length} signed up
                  </span>
                ) : null}
              </p>
              {parties[job.code]?.length ? (
                <p className="mt-1 font-serif text-sm text-[#b4a382]">
                  Party: {parties[job.code].join(", ")}
                </p>
              ) : null}
              <p className="mt-1 font-serif text-sm text-[#9a8a6a]">
                {[
                  job.job_type,
                  job.destination,
                  formatRing(job.ring),
                  job.threat,
                  formatPartySize(job),
                  job.duration,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                className="admin-button-quiet"
                onClick={() => toggleVisible(job)}
                disabled={busy}
              >
                {job.is_visible ? "Hide" : "Show"}
              </button>
              <button
                type="button"
                className="admin-button-quiet"
                onClick={() => {
                  setDraft(draftFromJob(job));
                  setEditing({ kind: "edit", id: job.id });
                  setNotice(null);
                }}
                disabled={busy}
              >
                Edit
              </button>
              <button
                type="button"
                className="admin-button-danger"
                onClick={() => remove(job)}
                disabled={busy}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Postgres errors are terse; name the common ones. */
function describe(message: string): string {
  if (message.includes("jobs_code_key"))
    return "That code is already taken. Every posting needs a unique code.";
  if (message.includes("jobs_party_size_check"))
    return "Party size must be 1–12, and the minimum cannot exceed the maximum.";
  if (message.includes("jobs_ring_check")) return "Ring must be 1–5.";
  if (message.includes("jobs_threat_check")) return "That threat level is not allowed.";
  if (message.includes("jobs_status_check")) return "That status is not allowed.";
  if (message.includes("row-level security"))
    return "The database refused the change. Your account is signed in but not in the admins table.";
  return message;
}
