import { STATUS_COLORS } from "./statusColors";

export const parseLatencyToSeconds = (latencyString?: string | null): number | null => {
  if (!latencyString || latencyString.toUpperCase() === "NA") return null;
  const value = parseFloat(latencyString);
  if (isNaN(value)) return null;

  if (latencyString.endsWith("h")) return value * 3600;
  if (latencyString.endsWith("d")) return value * 86400;
  if (latencyString.endsWith("m")) return value * 60;

  return value;
};

/**
 * The latency bands. This is the only place the numbers are defined: the map triangles, the
 * legend and the ON/OFF count all read it. A latency belongs to the first band whose
 * `belowSeconds` it is under. The last band is "OFF" (30 minutes or more, or no value).
 */
export const LATENCY_BANDS = [
  { key: "<10s", belowSeconds: 10, color: STATUS_COLORS.green, isOff: false },
  { key: "<1m", belowSeconds: 60, color: STATUS_COLORS.yellow, isOff: false },
  { key: "<3m", belowSeconds: 180, color: STATUS_COLORS.orange, isOff: false },
  { key: "<30m", belowSeconds: 1800, color: STATUS_COLORS.red, isOff: false },
  { key: ">30m", belowSeconds: Infinity, color: STATUS_COLORS.black, isOff: true },
] as const;

export type LatencyBand = (typeof LATENCY_BANDS)[number];

const OFF_BAND = LATENCY_BANDS[LATENCY_BANDS.length - 1];

/** Band of a station: its lowest valid latency among the first three values; OFF when none is valid. */
export const getLatencyBand = (input: { latencyStrings: string[] }): LatencyBand => {
  const validLatencies = [0, 1, 2]
    .map((i) => parseLatencyToSeconds(input.latencyStrings[i]))
    .filter((sec): sec is number => sec !== null);

  if (input.latencyStrings[0]?.toUpperCase() === "NA" || validLatencies.length === 0) {
    return OFF_BAND;
  }

  const minLatencySec = Math.min(...validLatencies);
  return LATENCY_BANDS.find((band) => minLatencySec < band.belowSeconds) ?? OFF_BAND;
};

export const getTriangleColor = <T extends { latencyStrings: string[] }>(input: T): string =>
  getLatencyBand(input).color;
