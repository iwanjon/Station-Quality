import dayjs from "dayjs";
import type { DataSource } from "../utilities/dataSource";

const formatDay = (date: string) => dayjs(date).format("DD MMM YYYY");
const formatSaved = (iso: string) => dayjs(iso).format("DD MMM YYYY HH:mm");

const PILL: Record<DataSource["source"], { label: string; className: string }> = {
  live: { label: "🌐 Fresh", className: "bg-blue-100 text-blue-700" },
  cache: { label: "📋 Cache", className: "bg-green-100 text-green-700" },
  backup: { label: "🗄️ Backup", className: "bg-amber-100 text-amber-800" },
};

/** One sentence on why a backup is shown, and which day it is from. */
function backupExplanation(source: DataSource): string {
  const why =
    source.reason === "window"
      ? `The upstream API is switched off${source.window ? ` from ${source.window.replace("-", " to ")}` : ""}${source.timeZone ? ` (${source.timeZone})` : ""}.`
      : source.reason === "no_data"
        ? `The upstream API has no data${source.requestedDate ? ` for ${formatDay(source.requestedDate)}` : ""} yet.`
        : "The upstream API is not responding.";
  const day = source.dataDate ? ` Showing saved data for ${formatDay(source.dataDate)}` : " Showing the last saved copy";
  const saved = source.savedAt ? ` (saved ${formatSaved(source.savedAt)}).` : ".";
  return `${why}${day}${saved}`;
}

/**
 * Fresh / Cache / Backup pill. With `detail`, a backup also explains itself in an amber note.
 * Renders nothing until the source is known.
 */
export function DataSourceBadge({
  source,
  detail = false,
  className = "",
}: {
  source: DataSource | null | undefined;
  detail?: boolean;
  className?: string;
}) {
  if (!source) return null;
  const pill = PILL[source.source];
  const explanation = source.source === "backup" ? backupExplanation(source) : undefined;

  if (detail && explanation) {
    return (
      <div
        role="status"
        data-testid="data-source"
        data-source={source.source}
        className={`rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900 ${className}`}
      >
        <span className={`mr-1.5 inline-block rounded px-1.5 py-0.5 font-semibold ${pill.className}`}>{pill.label}</span>
        {explanation}
      </div>
    );
  }

  return (
    <span
      data-testid="data-source"
      data-source={source.source}
      title={explanation}
      className={`inline-block rounded px-2 py-0.5 text-center text-xs font-medium ${pill.className} ${className}`}
    >
      {pill.label}
    </span>
  );
}
