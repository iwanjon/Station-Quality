import type { SlmonStatus } from "../components/dashboard/types";

/**
 * Keeping the last SLMON status when the feed is slow or fails.
 *
 * The dashboard keeps the last good answer in memory and in this browser, so that a reload paints
 * at once, and shows how old it is. Old values must not pass as live: after SLMON_STALE_AFTER_MS
 * they are dimmed, and after SLMON_UNKNOWN_AFTER_MS they are no longer used.
 */
export const SLMON_POLL_MS = 30_000; // after a good answer
export const SLMON_RETRY_MS = 10_000; // after a failure
export const SLMON_STALE_AFTER_MS = 5 * 60_000;
export const SLMON_UNKNOWN_AFTER_MS = 30 * 60_000;

const STORAGE_KEY = "slmon-last-good";

/** loading: nothing yet; fresh: up to 5 min old; stale: up to 30 min; unknown: older. */
export type SlmonFreshness = "loading" | "fresh" | "stale" | "unknown";

export const getSlmonFreshness = (fetchedAt: number | null, now: number): SlmonFreshness => {
  if (fetchedAt === null) return "loading";
  const age = now - fetchedAt;
  if (age > SLMON_UNKNOWN_AFTER_MS) return "unknown";
  if (age > SLMON_STALE_AFTER_MS) return "stale";
  return "fresh";
};

export interface SlmonSnapshot {
  /** When the data was fetched from SLMON, in this browser's clock. */
  fetchedAt: number;
  features: SlmonStatus[];
}

/** Only what the dashboard uses: station IP addresses and the rest of the feed are not kept. */
const compact = (feature: SlmonStatus): SlmonStatus => {
  const p = feature.properties;
  return {
    type: "Feature",
    properties: {
      sta: p.sta,
      time: p.time,
      ch1: p.ch1, ch2: p.ch2, ch3: p.ch3, ch4: p.ch4, ch5: p.ch5, ch6: p.ch6,
      latency1: p.latency1, latency2: p.latency2, latency3: p.latency3,
      latency4: p.latency4, latency5: p.latency5, latency6: p.latency6,
      timech1: p.timech1, timech2: p.timech2, timech3: p.timech3,
      timech4: p.timech4, timech5: p.timech5, timech6: p.timech6,
    },
    geometry: feature.geometry,
  };
};

export const saveSlmonSnapshot = (snapshot: SlmonSnapshot): void => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ fetchedAt: snapshot.fetchedAt, features: snapshot.features.map(compact) })
    );
  } catch {
    // Storage full or not allowed: the dashboard works without it.
  }
};

/** The saved snapshot, unless it is missing, unreadable or too old to be of use. */
export const loadSlmonSnapshot = (now: number): SlmonSnapshot | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (
      typeof saved?.fetchedAt !== "number" ||
      !Array.isArray(saved?.features) ||
      saved.features.length === 0 ||
      getSlmonFreshness(saved.fetchedAt, now) === "unknown"
    ) {
      return null;
    }
    return { fetchedAt: saved.fetchedAt, features: saved.features };
  } catch {
    return null;
  }
};
