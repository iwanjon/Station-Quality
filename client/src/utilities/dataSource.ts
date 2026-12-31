// Where QC and availability data came from, as the server reports it (server/services/upstreamBackup.js):
// the `X-Data-*` response headers, or `data_source` in availability bodies.
//  - live: just fetched from the upstream API
//  - cache: a recent copy from the server cache
//  - backup: a saved copy, because the upstream API is off (scheduled window), not answering, or has
//    no data for the day asked yet. `dataDate` is the day the copy describes.

export type DataSourceKind = "live" | "cache" | "backup";
export type BackupReason = "window" | "upstream_down" | "no_data";

export interface DataSource {
  source: DataSourceKind;
  reason?: BackupReason | null;
  requestedDate?: string | null;
  dataDate?: string | null;
  savedAt?: string | null;
  window?: string | null;
  timeZone?: string | null;
}

const KINDS: DataSourceKind[] = ["live", "cache", "backup"];

type HeaderBag = Record<string, unknown> | { get?: (name: string) => unknown } | undefined | null;

const header = (headers: HeaderBag, name: string): string | null => {
  if (!headers) return null;
  const value = (headers as Record<string, unknown>)[name];
  return typeof value === "string" && value !== "" ? value : null;
};

/** Reads the `X-Data-*` headers of an axios response; null if the server sent none. */
export function readDataSource(headers: HeaderBag): DataSource | null {
  const source = header(headers, "x-data-source");
  if (!source || !KINDS.includes(source as DataSourceKind)) return null;
  const windowHeader = header(headers, "x-data-window");
  const [window, timeZone] = windowHeader ? windowHeader.split(" ") : [null, null];
  return {
    source: source as DataSourceKind,
    reason: header(headers, "x-data-reason") as BackupReason | null,
    requestedDate: header(headers, "x-data-requested-date"),
    dataDate: header(headers, "x-data-date"),
    savedAt: header(headers, "x-data-saved-at"),
    window,
    timeZone,
  };
}

/** True when the data shown is a backup copy. */
export const isBackup = (source: DataSource | null | undefined): source is DataSource =>
  source?.source === "backup";
