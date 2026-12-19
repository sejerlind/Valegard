import {
  OUTCOME_LABELS,
  formatDate,
  paidFor,
  summarise,
  type ServiceRecord as Record,
} from "@/lib/job-log";
import { formatGold } from "@/lib/skills";

/**
 * A delver's service record. No interaction: a player reads their history
 * and the DM writes it from the Workshop page, so this stays a server
 * component and ships no JavaScript.
 */
export function ServiceRecord({ record }: { record: Record }) {
  const { entries } = record;

  if (entries.length === 0) {
    return (
      <div className="admin-panel text-center">
        <p className="font-serif text-[#b4a382]">
          Nothing on the record yet. A job joins it when the DM marks it
          finished.
        </p>
      </div>
    );
  }

  return (
    <div>
      <p className="record-summary">{summarise(entries)}</p>

      <ol className="mt-4 flex flex-col gap-2">
        {entries.map((entry) => {
          const paid = paidFor(entry, record);

          return (
            <li key={entry.id} className="record-row" data-outcome={entry.outcome}>
              <div className="record-when">
                <span className="record-date">{formatDate(entry.happened_at)}</span>
                <span className="record-code">{entry.job_code}</span>
              </div>

              <div className="record-what">
                <p className="record-title">{entry.job_title}</p>
                {entry.destination && (
                  <p className="record-where">
                    {entry.destination}
                    {entry.ring !== null && ` · Ring ${entry.ring}`}
                    {entry.threat && entry.threat !== "Unknown" && (
                      <span data-threat={entry.threat}>
                        {" · "}
                        <span className="threat-dot" />
                        {entry.threat}
                      </span>
                    )}
                  </p>
                )}
                {entry.note && <p className="record-note">{entry.note}</p>}
              </div>

              <div className="record-end">
                <span className="record-outcome">
                  {OUTCOME_LABELS[entry.outcome]}
                </span>
                {paid !== null && (
                  <span className="record-paid">{formatGold(paid)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
