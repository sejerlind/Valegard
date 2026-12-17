"use client";

import { useState } from "react";
import { THREAT_LEVELS, JOB_STATUSES, type Job } from "@/lib/jobs";
import { RING_MAX, RING_MIN, ringNumeral, findRing } from "@/data/rings";

/** A job being edited. Numbers are strings so the inputs can be emptied. */
export type Draft = {
  code: string;
  title: string;
  job_type: string;
  client: string;
  destination: string;
  threat: string;
  ring: string;
  party_min: string;
  party_max: string;
  reward: string;
  duration: string;
  summary: string;
  objectives: string;
  notice: string;
  status: string;
  sort_order: string;
  is_visible: boolean;
};

export const BLANK_DRAFT: Draft = {
  code: "",
  title: "",
  job_type: "",
  client: "",
  destination: "",
  threat: "Unknown",
  ring: "",
  party_min: "",
  party_max: "",
  reward: "",
  duration: "",
  summary: "",
  objectives: "",
  notice: "",
  status: "open",
  sort_order: "0",
  is_visible: true,
};

export function draftFromJob(job: Job): Draft {
  return {
    code: job.code,
    title: job.title,
    job_type: job.job_type,
    client: job.client,
    destination: job.destination,
    threat: job.threat,
    ring: job.ring === null ? "" : String(job.ring),
    party_min: job.party_min === null ? "" : String(job.party_min),
    party_max: job.party_max === null ? "" : String(job.party_max),
    reward: job.reward,
    duration: job.duration,
    summary: job.summary ?? "",
    objectives: job.objectives.join("\n"),
    notice: job.notice ?? "",
    status: job.status,
    sort_order: String(job.sort_order),
    is_visible: job.is_visible,
  };
}

const numberOrNull = (value: string) =>
  value.trim() === "" ? null : Number(value);

/** Turns the form state into the row shape Supabase expects. */
export function draftToRow(draft: Draft) {
  return {
    code: draft.code.trim(),
    title: draft.title.trim(),
    job_type: draft.job_type.trim(),
    client: draft.client.trim(),
    destination: draft.destination.trim(),
    threat: draft.threat,
    ring: numberOrNull(draft.ring),
    party_min: numberOrNull(draft.party_min),
    party_max: numberOrNull(draft.party_max),
    reward: draft.reward.trim(),
    duration: draft.duration.trim(),
    summary: draft.summary.trim() || null,
    objectives: draft.objectives
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
    notice: draft.notice.trim() || null,
    status: draft.status,
    sort_order: Number(draft.sort_order) || 0,
    is_visible: draft.is_visible,
  };
}

/** Mirrors the database check constraints, so bad input is caught here. */
export function validate(draft: Draft): string | null {
  const required: [keyof Draft, string][] = [
    ["code", "Code"],
    ["title", "Title"],
    ["job_type", "Type"],
    ["client", "Client"],
    ["destination", "Destination"],
    ["reward", "Reward"],
    ["duration", "Duration"],
  ];
  for (const [key, label] of required) {
    if (!String(draft[key]).trim()) return `${label} is required.`;
  }

  const min = numberOrNull(draft.party_min);
  const max = numberOrNull(draft.party_max);
  for (const [value, label] of [
    [min, "Party minimum"],
    [max, "Party maximum"],
  ] as const) {
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > 12))
      return `${label} must be a whole number from 1 to 12.`;
  }
  if (min !== null && max !== null && min > max)
    return "Party minimum cannot be larger than the maximum.";

  const ring = numberOrNull(draft.ring);
  if (
    ring !== null &&
    (!Number.isInteger(ring) || ring < RING_MIN || ring > RING_MAX)
  )
    return `Ring must be a whole number from ${RING_MIN} to ${RING_MAX}.`;

  return null;
}

type Props = {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onSubmit: () => void;
  onCancel: () => void;
  busy: boolean;
  submitLabel: string;
};

export function JobForm({
  draft,
  onChange,
  onSubmit,
  onCancel,
  busy,
  submitLabel,
}: Props) {
  const [touched, setTouched] = useState(false);
  const problem = touched ? validate(draft) : null;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    onChange({ ...draft, [key]: value });

  return (
    <form
      className="admin-form"
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (validate(draft)) return;
        onSubmit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" hint="Shown large on the tag, e.g. J-08">
          <input
            className="admin-input"
            value={draft.code}
            onChange={(e) => set("code", e.target.value)}
          />
        </Field>

        <Field label="Title">
          <input
            className="admin-input"
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </Field>

        <Field label="Type" hint="Survey, Hunt, Escort…">
          <input
            className="admin-input"
            value={draft.job_type}
            onChange={(e) => set("job_type", e.target.value)}
          />
        </Field>

        <Field label="Client">
          <input
            className="admin-input"
            value={draft.client}
            onChange={(e) => set("client", e.target.value)}
          />
        </Field>

        <Field label="Destination">
          <input
            className="admin-input"
            value={draft.destination}
            onChange={(e) => set("destination", e.target.value)}
          />
        </Field>

        <Field label="Threat">
          <select
            className="admin-input"
            value={draft.threat}
            onChange={(e) => set("threat", e.target.value)}
          >
            {THREAT_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Ring" hint="How far beyond the Barrier">
          <select
            className="admin-input"
            value={draft.ring}
            onChange={(e) => set("ring", e.target.value)}
          >
            <option value="">Not set</option>
            {Array.from({ length: RING_MAX }, (_, i) => i + 1).map((n) => {
              const name = findRing(n)?.name.trim();
              return (
                <option key={n} value={String(n)}>
                  Ring {ringNumeral(n)}
                  {name ? ` — ${name}` : ""}
                </option>
              );
            })}
          </select>
        </Field>

        <Field label="Duration" hint="Free text, e.g. 4 days">
          <input
            className="admin-input"
            value={draft.duration}
            onChange={(e) => set("duration", e.target.value)}
          />
        </Field>

        <Field label="Party size" hint="Lowest and highest, 1–12">
          <div className="flex items-center gap-2">
            <input
              className="admin-input"
              inputMode="numeric"
              placeholder="min"
              value={draft.party_min}
              onChange={(e) => set("party_min", e.target.value)}
            />
            <span className="text-[#9a8a6a]">–</span>
            <input
              className="admin-input"
              inputMode="numeric"
              placeholder="max"
              value={draft.party_max}
              onChange={(e) => set("party_max", e.target.value)}
            />
          </div>
        </Field>

        <Field label="Reward">
          <input
            className="admin-input"
            value={draft.reward}
            onChange={(e) => set("reward", e.target.value)}
          />
        </Field>

        <Field label="Status">
          <select
            className="admin-input"
            value={draft.status}
            onChange={(e) => set("status", e.target.value)}
          >
            {JOB_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Sort order" hint="Lower pins higher on the board">
          <input
            className="admin-input"
            inputMode="numeric"
            value={draft.sort_order}
            onChange={(e) => set("sort_order", e.target.value)}
          />
        </Field>
      </div>

      <Field label="Summary" hint="Shown when a player expands the brief">
        <textarea
          className="admin-input min-h-24"
          value={draft.summary}
          onChange={(e) => set("summary", e.target.value)}
        />
      </Field>

      <Field label="Objectives" hint="One per line">
        <textarea
          className="admin-input min-h-24"
          value={draft.objectives}
          onChange={(e) => set("objectives", e.target.value)}
        />
      </Field>

      <Field label="Notice" hint="Small caps line across the bottom of the tag">
        <input
          className="admin-input"
          value={draft.notice}
          onChange={(e) => set("notice", e.target.value)}
        />
      </Field>

      <label className="flex items-center gap-3 font-serif text-[#d8c6a4]">
        <input
          type="checkbox"
          checked={draft.is_visible}
          onChange={(e) => set("is_visible", e.target.checked)}
          className="h-4 w-4 accent-[#c9a861]"
        />
        Visible on the public board
      </label>

      {problem && (
        <p role="alert" className="admin-error">
          {problem}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="submit" className="admin-button" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
        <button
          type="button"
          className="admin-button-quiet"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <span className="admin-label">{label}</span>
      {children}
      {hint && <p className="admin-hint">{hint}</p>}
    </div>
  );
}
