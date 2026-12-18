"use client";

import { useMemo, useState } from "react";
import { JobTag } from "@/components/JobTag";
import type { Job } from "@/lib/jobs";

type Filter = "all" | "open" | "claimed" | "expired";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "open", label: "Available" },
  { id: "claimed", label: "Claimed" },
  { id: "expired", label: "Lapsed" },
  { id: "all", label: "Everything" },
];

function matches(job: Job, filter: Filter) {
  if (filter === "all") return true;
  return job.status === filter;
}

export function JobBoard({
  jobs,
  viewerId,
  names,
}: {
  jobs: Job[];
  viewerId: string | null;
  names: Record<string, string>;
}) {
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (!matches(job, filter)) return false;
      if (!needle) return true;
      return [job.code, job.title, job.job_type, job.client, job.destination]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [jobs, filter, query]);

  const countFor = (id: Filter) => jobs.filter((job) => matches(job, id)).length;

  return (
    <>
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className="filter-chip"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label} ({countFor(id)})
            </button>
          ))}
        </div>

        <label className="flex items-center gap-3">
          <span className="sr-only">Search postings</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search postings…"
            className="w-56 rounded-sm border border-[rgba(196,171,126,0.3)] bg-black/25 px-3 py-2 font-serif text-sm text-[#e8d9bd] outline-none placeholder:text-[#8d7a59] focus:border-[rgba(196,171,126,0.6)]"
          />
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="py-20 text-center font-serif text-lg italic text-[#9a8a6a]">
          Nothing pinned here right now. Check back after the next airship.
        </p>
      ) : (
        <div className="grid items-start gap-10 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((job, index) => (
            <JobTag
              key={job.id}
              job={job}
              index={index}
              viewerId={viewerId}
              names={names}
            />
          ))}
        </div>
      )}
    </>
  );
}
