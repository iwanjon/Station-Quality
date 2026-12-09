import { useEffect, useState } from "react";
import { SLMON_STALE_AFTER_MS, type SlmonFreshness } from "../../utilities/slmonSnapshot";

const utcTime = (ms: number) => new Date(ms).toISOString().slice(11, 19);

const ageText = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 90) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
};

/** Says whether the latency on the map and in the table is live, delayed or unknown. */
export const LatencyStatus = ({
  freshness,
  failing,
  fetchedAt,
}: {
  freshness: SlmonFreshness;
  /** The latest request failed, or the server could only give an old copy. */
  failing: boolean;
  /** When the data shown was fetched from SLMON, in this browser's clock. */
  fetchedAt: number | null;
}) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const age = fetchedAt === null ? 0 : now - fetchedAt;
  // A copy a few seconds old is normal between two refreshes; a failure is only worth showing
  // once the data is no longer fresh.
  const delayed = freshness === "stale" || (failing && age > SLMON_STALE_AFTER_MS / 10);

  let dot = "#16a34a";
  let tone = "bg-white/90 text-gray-800";
  // Normal: just "Live". The time is shown only when something is not normal.
  let text = "Live";

  if (freshness === "loading") {
    dot = "#a3a3a3";
    text = "Loading latency…";
  } else if (freshness === "unknown") {
    dot = "#dc2626";
    tone = "bg-red-50 text-red-800";
    text = `SLMON unreachable for over 30 min · latency unknown (last data ${fetchedAt === null ? "" : utcTime(fetchedAt)} UTC)`;
  } else if (delayed) {
    dot = "#f59e0b";
    tone = "bg-amber-50 text-amber-900";
    text = `Delayed · showing data from ${fetchedAt === null ? "" : utcTime(fetchedAt)} UTC (${ageText(age)} ago) · retrying`;
  }

  return (
    <div
      className={`pointer-events-none absolute right-3 top-3 z-[10] flex max-w-[70%] items-center gap-2 rounded-md px-2 py-1 text-[11px] font-medium shadow ${tone}`}
      role="status"
    >
      <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
      <span>{text}</span>
    </div>
  );
};
