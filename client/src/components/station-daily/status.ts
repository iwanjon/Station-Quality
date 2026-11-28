/**
 * Normalizes QC status values from English or raw API format to standardized Indonesian.
 */
export const normalizeStatusResult = (rawResult?: string | null): string => {
  if (!rawResult || rawResult === "No Data" || rawResult === "Mati") return "Mati";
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
      return "bg-gray-200 text-gray-800";
    default:
      return "bg-gray-100 text-gray-700";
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
  return "#374151"; // Mati / dark slate
};
