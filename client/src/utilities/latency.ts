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
 *
 * The first band, `<0s`, is a negative latency. It cannot be real: the station clock is ahead of
 * the server's. It is not OFF (data is arriving) and not green (the value is wrong), so it gets
 * its own colour and a warning sign (`warning`).
 */
export const LATENCY_BANDS = [
  { key: "<0s", label: "⚠ <0s", belowSeconds: 0, color: STATUS_COLORS.purple, isOff: false, warning: true },
  { key: "<10s", label: "<10s", belowSeconds: 10, color: STATUS_COLORS.green, isOff: false, warning: false },
  { key: "<1m", label: "<1m", belowSeconds: 60, color: STATUS_COLORS.yellow, isOff: false, warning: false },
  { key: "<3m", label: "<3m", belowSeconds: 180, color: STATUS_COLORS.orange, isOff: false, warning: false },
  { key: "<30m", label: "<30m", belowSeconds: 1800, color: STATUS_COLORS.red, isOff: false, warning: false },
  { key: ">30m", label: ">30m", belowSeconds: Infinity, color: STATUS_COLORS.black, isOff: true, warning: false },
] as const;

/** Shown when the mouse is over a `warning` band. */
export const NEGATIVE_LATENCY_NOTE = "Negative latency: the station clock is ahead of the server. Check the station time.";

export type LatencyBand = (typeof LATENCY_BANDS)[number];

const OFF_BAND = LATENCY_BANDS[LATENCY_BANDS.length - 1];

/**
 * The two sensors of a station and the feed channels of each (0-based: channel 1 is index 0):
 * the seismometer is channels 1 to 3 (SHZ/SHN/SHE on most stations), the accelerometer 4 to 6
 * (HNZ/HNN/HNE).
 */
export const SENSOR_CHANNELS = {
  seismometer: [0, 1, 2],
  accelerometer: [3, 4, 5],
} as const;

export type SensorGroup = keyof typeof SENSOR_CHANNELS;

export const SENSOR_LABELS: Record<SensorGroup, string> = {
  seismometer: "Seismometer",
  accelerometer: "Accelerometer",
};

type LatencyInput = { latencyStrings: string[]; lastDataStrings?: string[] };

/**
 * The latency of a station for one sensor: the lowest valid value among its three channels, as
 * seconds and as the text SLMON sent. OFF (no seconds) when the sensor's first channel is NA or
 * none of its channels is valid.
 */
export const getPrimaryLatency = (
  input: LatencyInput,
  sensor: SensorGroup = "seismometer"
): { seconds: number | null; text: string; band: LatencyBand; lastData: string | null } => {
  const channels: readonly number[] = SENSOR_CHANNELS[sensor];
  /** The time (UTC, to the second) of the last data of channel `i`; the feed adds fractions of a second. */
  const lastDataOf = (i: number) => input.lastDataStrings?.[i]?.slice(0, 19) || null;

  const valid = channels
    .map((i) => ({ seconds: parseLatencyToSeconds(input.latencyStrings[i]), text: input.latencyStrings[i], index: i }))
    .filter((v): v is { seconds: number; text: string; index: number } => v.seconds !== null);

  if (input.latencyStrings[channels[0]]?.toUpperCase() === "NA" || valid.length === 0) {
    // OFF: the newest last-data time of the sensor's channels, if there is one.
    const newest = channels.map(lastDataOf).filter((t): t is string => t !== null).sort().at(-1) ?? null;
    return { seconds: null, text: "OFF", band: OFF_BAND, lastData: newest };
  }

  const lowest = valid.reduce((a, b) => (b.seconds < a.seconds ? b : a));
  const band = LATENCY_BANDS.find((b) => lowest.seconds < b.belowSeconds) ?? OFF_BAND;
  return { seconds: lowest.seconds, text: lowest.text, band, lastData: lastDataOf(lowest.index) };
};

/** Band of a station for one sensor (see getPrimaryLatency). */
export const getLatencyBand = (input: LatencyInput, sensor: SensorGroup = "seismometer"): LatencyBand =>
  getPrimaryLatency(input, sensor).band;

export const getTriangleColor = (input: LatencyInput, sensor: SensorGroup = "seismometer"): string =>
  getLatencyBand(input, sensor).color;
