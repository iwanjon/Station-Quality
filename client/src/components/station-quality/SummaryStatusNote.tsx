import dayjs from "dayjs";
import type { DataSource } from "../../utilities/dataSource";

const day = (date: string) => dayjs(date).format("DD MMM YYYY");

interface Props {
  /** The date chosen on the page (YYYY-MM-DD). */
  date: string;
  /** Where the QC summary came from; null when the request failed or the server did not say. */
  source: DataSource | null;
  /** The request failed: no data and no saved copy. */
  failed: boolean;
  /** Stations in the QC summary. */
  count: number;
}

/**
 * One line under the Station Quality chart: which day the QC results are for and where they came
 * from (Fresh / Cache / Backup), or, without any results, that the Mati counts are not real.
 */
export function SummaryStatusNote({ date, source, failed, count }: Props) {
  if (failed || count === 0) {
    return (
      <p role="alert" data-testid="summary-status" data-status="none"
        className="rounded-md border border-red-300 bg-red-50 px-2 py-1.5 text-[11px] leading-snug text-red-800">
        <span className="font-semibold">No QC data for {day(date)}.</span>{" "}
        {failed
          ? "The QC API is not answering and no saved copy exists."
          : "The QC API has no results for this day yet, and no saved copy exists."}{" "}
        Stations show as Mati because there is no result, not because they were found down.
      </p>
    );
  }

  if (source?.source === "backup") {
    const shown = source.dataDate ?? date;
    return (
      <p data-testid="summary-status" data-status="backup"
        className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-900">
        <span className="font-semibold">🗄️ Backup: QC results of {day(shown)}</span>
        {shown !== date && <> (you chose {day(date)})</>}
        {source.savedAt && <>, saved {dayjs(source.savedAt).format("DD MMM YYYY HH:mm")}</>}.
      </p>
    );
  }

  if (source?.source === "cache") {
    return (
      <p data-testid="summary-status" data-status="cache"
        className="rounded-md border border-green-200 bg-green-50 px-2 py-1.5 text-[11px] leading-snug text-green-800">
        <span className="font-semibold">📋 Cache: QC results of {day(date)}</span>, a recent copy from the
        server (less than an hour old).
      </p>
    );
  }

  return (
    <p data-testid="summary-status" data-status="live"
      className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] leading-snug text-blue-800">
      <span className="font-semibold">🌐 Fresh: QC results of {day(date)}</span>, just fetched from the QC API.
    </p>
  );
}
