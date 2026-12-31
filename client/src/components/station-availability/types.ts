import type { DataSource } from "../../utilities/dataSource";

export interface StationData {
  timestamp: string;
  availability: number | null;
  note?: string;
}

export interface APIResponse {
  success: boolean;
  message: string;
  cached: boolean;
  cache_key: string;
  /** Fresh, cache or backup; missing from older servers. */
  data_source?: DataSource;
  meta: {
    stationCount: number;
    dateRange: {
      start_date: string;
      end_date: string;
    };
  };
  data: Record<string, StationData[]>;
}

export interface StationMetadata {
  kode_stasiun: string;
  prioritas: string;
  upt_penanggung_jawab: string;
  provinsi: string;
  jaringan: string;
}

export interface Station {
  id: number;
  kode: string;
  prioritas?: string;
  upt_penanggung_jawab?: string;
  provinsi?: string;
  jaringan?: string;
  monthlyData: Record<string, number | null>;
  dailyData: Record<string, number | null>;
  totalDays: number;
  availableDays: number;
  missingDays: number;
}

export interface DateRange {
  startYear: number;
  startMonth: number;
  endYear: number;
  endMonth: number;
}

export interface ChartDataPoint {
  month: string;
  counts: Record<string, number>;
  [key: string]: string | number | Record<string, number>;
}

export interface ApiInfo {
  cached: boolean;
  source: DataSource;
  totalStations: number;
  dateRange: string;
}

export type ViewMode = "monthly" | "daily";
