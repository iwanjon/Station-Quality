import { NO_DATA_LABEL } from "../../utilities/qualityLabels";

/**
 * Normalizes QC status values from English or raw API format to standardized Indonesian.
 * Mati (score 0) stays Mati; a missing result is NO_DATA_LABEL, not Mati.
 */
export const normalizeStatusResult = (rawResult?: string | null): string => {
  if (!rawResult || rawResult === "No Data") return NO_DATA_LABEL;
  if (rawResult === "Off" || rawResult === "Mati") return "Mati";
  if (rawResult === "Good" || rawResult === "Baik") return "Baik";
  if (rawResult === "Fair" || rawResult === "Cukup Baik") return "Cukup Baik";
  if (rawResult === "Poor" || rawResult === "Buruk") return "Buruk";
  return rawResult;
};

/**
 * Returns consistent Tailwind style class for status badges matching StationQuality.
 */
export const getStatusBadgeStyle = (result: string): string => {
  switch (result) {
    case "Baik":
      return "bg-green-100 text-green-800";
    case "Cukup Baik":
      return "bg-orange-100 text-orange-800";
    case "Buruk":
      return "bg-red-100 text-red-800";
    case "Mati":
      return "bg-gray-700 text-white";
    default:
      return "bg-gray-100 text-gray-500"; // NO_DATA_LABEL
  }
};

/**
 * Returns map marker pin color matching the active QC status.
 */
export const getMarkerColorByResult = (result?: string | null): string => {
  const norm = normalizeStatusResult(result);
  if (norm === "Baik") return "#14b8a6";
  if (norm === "Cukup Baik") return "#fb923c";
  if (norm === "Buruk") return "#ef4444";
  if (norm === "Mati") return "#374151"; // dark slate
  return "#9ca3af"; // no data: grey
};
