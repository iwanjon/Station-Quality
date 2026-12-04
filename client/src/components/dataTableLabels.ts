/** The fixed wording of DataTable. The default is Indonesian, as on most pages. */
export interface DataTableLabels {
  noData: string;
  previous: string;
  next: string;
  page: string;
  of: string;
  goToPage: string;
  show: string;
  all: string;
  showing: string;
  filteredFrom: string;
}

export const INDONESIAN_TABLE_LABELS: DataTableLabels = {
  noData: "Tidak ada data tersedia",
  previous: "Sebelumnya",
  next: "Selanjutnya",
  page: "Halaman",
  of: "dari",
  goToPage: "Ke halaman",
  show: "Tampilkan",
  all: "Semua",
  showing: "Menampilkan",
  filteredFrom: "disaring dari",
};

export const ENGLISH_TABLE_LABELS: DataTableLabels = {
  noData: "No data available",
  previous: "Previous",
  next: "Next",
  page: "Page",
  of: "of",
  goToPage: "Go to page",
  show: "Show",
  all: "All",
  showing: "Showing",
  filteredFrom: "filtered from",
};
