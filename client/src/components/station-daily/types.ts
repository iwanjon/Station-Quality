// Interface untuk data stasiun yang lebih lengkap
export interface StationData {
  stasiun_id: number;
  kode_stasiun: string;
  lintang: number;
  bujur: number;
  lokasi: string;
  provinsi: string;
  upt_penanggung_jawab: string;
  jaringan: string;
  prioritas: string;
  // Tambahkan properti lain jika dibutuhkan
}

export interface SiteQualityData {
  code: string;
  geology: string;
  vs30: string;
  photovoltaic: string;
  hvsr: number;
  psd: number;
  score: number;
  site_quality: string;
}

// Interface baru untuk data status stasiun
export interface StationStatusData {
  date: string;
  code: string;
  quality_percentage: number;
  result: string;
  details: string;
  network: string;
  site_quality: string | null;
  network_group: string;
  balai: number;
  upt: string;
  communication: string;
  digitizer: string;
  year: number;
}
