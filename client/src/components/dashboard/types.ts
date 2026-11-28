import { type Stasiun } from "../../types/station";

export interface TableStasiun extends Stasiun {
  qc_result?: string | null;
  quality_percentage?: number | null;
}

export interface SlmonMap extends SlmonStatus, QCSummaryBase {
  type: "Feature";
}

export interface SlmonStatus {
  type: "Feature";
  properties: {
    sta: string;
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
}

export interface QCSummaryBase {
  code: string;
  quality_percentage: number | null;
  result: string |null;
  site_quality: string | null;
  latencyStrings: string[];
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
