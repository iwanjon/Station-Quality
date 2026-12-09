import { type Stasiun } from "../../types/station";

export interface TableStasiun extends Stasiun {
  qc_result?: string | null;
  quality_percentage?: number | null;
  /** Pie and filter category of the quality (see qualityCategory.ts). */
  quality_key?: string;
  availability_percentage?: number | null;
  /** Availability band key, or "No Data" (see availabilityCategory.ts). */
  availability_key?: string;
  /** Lowest SLMON latency in seconds; null when the station is OFF or not in the feed. */
  latency_seconds?: number | null;
  latency_text?: string;
  /** Latency band key (utilities/latency.ts); null when the station is not in the SLMON feed. */
  latency_key?: string | null;
  /** Time of the last data (UTC, "YYYY-MM-DD HH:mm:ss") of the channel that gives the latency. */
  last_data?: string | null;
  /**
   * The same four values for the other sensor (the accelerometer while the seismometer is selected,
   * and the other way round), for the optional "other sensor" columns.
   */
  other_latency_seconds?: number | null;
  other_latency_text?: string;
  other_latency_key?: string | null;
  other_last_data?: string | null;
  /** GSM, Idirect, ... taken from `digitizer_komunikasi` (utilities/communication.ts). */
  communication?: string;
}

export interface SlmonMap extends SlmonStatus, QCSummaryBase {
  type: "Feature";
}

export interface SlmonStatus {
  type: "Feature";
  properties: {
    sta: string;
    /** When SLMON last polled (the same for every station). */
    time?: string;
    /** Channel names (SHZ, HNZ, ...): channels 1 to 3 are the seismometer, 4 to 6 the accelerometer. */
    ch1?: string;
    ch2?: string;
    ch3?: string;
    ch4?: string;
    ch5?: string;
    ch6?: string;
    /** Time of the last data of each channel, in UTC. */
    timech1?: string;
    timech2?: string;
    timech3?: string;
    timech4?: string;
    timech5?: string;
    timech6?: string;
    latency1?: string;
    latency2?: string;
    latency3?: string;
    latency4?: string;
    latency5?: string;
    latency6?: string;
    color1?: string;
    color2?: string;
    color3?: string;
    color4?: string;
    color5?: string;
    color6?: string;
  };
  geometry: {
    type: "Point";
    coordinates: [string, string, number];
  };
}

export interface SlmonFeatureCollection {
  type: "FeatureCollection";
  features: SlmonStatus[];
  /** Set by our server: true when SLMON failed and this is the last good copy. */
  stale?: boolean;
  /** How old the server's copy is, in seconds. */
  age_seconds?: number;
}

export interface QCSummaryBase {
  code: string;
  quality_percentage: number | null;
  result: string |null;
  site_quality: string | null;
  latencyStrings: string[];
  /** Time of the last data of channels 1 to 6 (UTC), same order as `latencyStrings`; "" when unknown. */
  lastDataStrings?: string[];
  /** Names of channels 1 to 6 (SHZ, ..., HNZ, ...), same order; "" when unknown. */
  channelNames?: string[];
}

export interface QCSummary extends QCSummaryBase{
  date: string;
  details: string;
  network: string;
  geometry: {
    type: string;
    coordinates: [number, number, number];
  };
  primaryLatency: number | null;
  primaryColor: string;
}

export interface StackedBarData {
  date: string;
  ON: number;
  OFF: number;
}
