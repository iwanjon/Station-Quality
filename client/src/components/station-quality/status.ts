import { NO_DATA_LABEL } from "../../utilities/qualityLabels";

// Mati = the API says the station is dead (score 0). NO_DATA_LABEL = no result for that day.
export const STATUS_CONFIG: { [key: string]: { label: string; color: string; textColor: string } } = {
  "Baik": { label: "Baik", color: "#22c55e", textColor: "text-white" },
  "Cukup Baik": { label: "Cukup Baik", color: "#fb923c", textColor: "text-white" },
  "Buruk": { label: "Buruk", color: "#ef4444", textColor: "text-white" },
  "Mati": { label: "Mati", color: "#374151", textColor: "text-white" },
  [NO_DATA_LABEL]: { label: NO_DATA_LABEL, color: "#9ca3af", textColor: "text-white" },
  "No Data": { label: NO_DATA_LABEL, color: "#9ca3af", textColor: "text-white" },
  "default": { label: "N/A", color: "#9ca3af", textColor: "text-white" },
};

export const getColorByResult = (result: string | null): string => {
  return STATUS_CONFIG[result || "default"]?.color || STATUS_CONFIG.default.color;
};
