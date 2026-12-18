"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatPartySize, type Job } from "@/lib/jobs";
import { formatRing } from "@/data/rings";
import { PartyButton } from "@/components/PartyButton";

const STATUS_LABEL: Record<Job["status"], string> = {
  open: "Open",
  claimed: "Claimed",
  completed: "Completed",
  expired: "Expired",
};

type Props = {
  job: Job;
  /** Index on the board; used only to vary the pinned angle. */
  index?: number;
  /** The signed-in reader, so a tag can show whether it is theirs. */
  viewerId?: string | null;
  /** Account id to character name, for the party list. */
  names?: Record<string, string>;
};

export function JobTag({
  job,
  index = 0,
  viewerId = null,
  names = {},
}: Props) {
  const [open, setOpen] = useState(false);
  const [briefHeight, setBriefHeight] = useState(0);
  const innerRef = useRef<HTMLDivElement>(null);
  const briefId = useId();

  /*
   * Transitioning to "auto" is not animatable, so the open height is measured.
   * The observer keeps it correct when the text reflows — late web fonts, a
   * window resize, or the board changing width.
   */
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;

    const measure = () => setBriefHeight(el.scrollHeight);
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hasBrief = Boolean(job.summary) || job.objectives.length > 0;
  const party = formatPartySize(job);
  const ring = formatRing(job.ring);
  const tilt = [-0.7, 0.5, -0.4, 0.8, -0.6, 0.35][index % 6];

  return (
    <article
      className="tag"
      data-threat={job.threat}
      data-open={open}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <span className="tag-pin" aria-hidden="true" />

      {job.status !== "open" && (
        <span className="tag-stamp" data-status={job.status}>
          {STATUS_LABEL[job.status]}
        </span>
      )}

      <p className="tag-eyebrow">Valegard — {job.job_type} Posting</p>

      <h2 className="tag-code mt-1">{job.code}</h2>
      <p className="tag-title mt-0.5">{job.title}</p>

      <hr className="tag-rule mt-3 mb-1" />

      <dl className="mb-3">
        <Row label="Client" value={job.client} />
        <Row label="Destination" value={job.destination} />
        {ring && <Row label="Ring" value={ring} />}
        <Row
          label="Threat"
          value={
            <>
              <span className="threat-dot" aria-hidden="true" />
              {job.threat}
            </>
          }
        />
        {party && <Row label="Party" value={party} />}
        <Row label="Duration" value={job.duration} />
        <Row label="Reward" value={job.reward} valueClassName="tag-value-reward" />
      </dl>

      {hasBrief && (
        <>
          <button
            type="button"
            className="tag-toggle block w-full text-center"
            aria-expanded={open}
            aria-controls={briefId}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Close brief" : "Read brief"}
            <span className="tag-toggle-caret" aria-hidden="true">
              ▾
            </span>
          </button>

          {/* Kept mounted so the open/close height can transition. */}
          <div
            id={briefId}
            className="tag-brief-wrap"
            style={{ height: open ? briefHeight : 0 }}
            aria-hidden={!open}
          >
            <div className="tag-brief-inner" ref={innerRef}>
              <div className="pt-3">
                {job.summary && <p className="tag-brief">{job.summary}</p>}

                {job.objectives.length > 0 && (
                  <>
                    <p className="tag-label mt-3 mb-1">Objectives</p>
                    <ul className="tag-brief list-none space-y-1">
                      {job.objectives.map((objective) => (
                        <li key={objective} className="flex gap-2">
                          <span aria-hidden="true" className="tag-bullet">
                            ◆
                          </span>
                          <span>{objective}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      <PartyButton job={job} viewerId={viewerId} names={names} />

      <hr className="tag-rule-dashed mt-4 mb-2" />
      <p className="tag-notice">
        {job.notice ?? "Handle with care — return before nightfall"}
      </p>
    </article>
  );
}

function Row({
  label,
  value,
  valueClassName = "",
}: {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="tag-row">
      <dt className="tag-label">{label}</dt>
      <dd className={`tag-value ${valueClassName}`}>{value}</dd>
    </div>
  );
}
