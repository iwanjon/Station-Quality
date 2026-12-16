// --- INTERFACES ---

export interface Stasiun {
  stasiun_id: number;
  net: string;
  kode_stasiun: string;
  lintang: number;
  bujur: number;
  elevasi: number;
  lokasi: string;
  provinsi: string;
  upt_penanggung_jawab: string;
  status: string;
  tahun_instalasi: number;
  jaringan: string;
  prioritas: string;
  keterangan: string | null;
  status_accelerometer: string; // Remapped from old s.accelerometer
  accelerometer: string | null;  // New dynamic Column 1 from history
  seismometer: string | null;    // New dynamic Column 2 from history
  accelerometer_status?: "active" | "inactive"; // an in-use history row measures acceleration (M/S**2)
  digitizer_komunikasi: string;
  tipe_shelter: string | null;
  lokasi_shelter: string;
  penjaga_shelter: string;
  kondisi_shelter: string;
  assets_shelter: string;
  access_shelter: string;
  photo_shelter: string;
  penggantian_terakhir_alat: string | null;
  updated_at: string;
}
