import { STATUS_COLORS } from "../../utilities/statusColors";

/**
 * Dashboard data quality categories, in display order (best first). `key` is what the pie slices,
 * the legend, the table and the filter all show, so the wording is the same everywhere.
 * `color` is the pie colour; `soft` and `softText` are the tint and text of the table badge.
 */
export const QUALITY_CATEGORIES = [
  { key: "Good", color: STATUS_COLORS.green, soft: "#dcfce7", softText: "#166534" },
  { key: "Fair", color: STATUS_COLORS.orange, soft: "#ffedd5", softText: "#9a3412" },
  { key: "Poor", color: STATUS_COLORS.red, soft: "#fee2e2", softText: "#991b1b" },
  { key: "Off", color: STATUS_COLORS.slate, soft: "#e5e7eb", softText: "#1f2937" },
  // Keep "No Data" last: the page uses the last entry as the look of a missing result.
  { key: "No Data", color: STATUS_COLORS.grey, soft: "#f3f4f6", softText: "#4b5563" },
] as const;

export const NO_QUALITY_DATA = "No Data";

/**
 * Category of a QC result from the upstream API (`Baik` / `Cukup Baik` / `Buruk` / `Mati`).
 * Mati (score 0) is Off; only a missing or unknown result is No Data.
 */
export const getQualityKey = (result: string | null | undefined): string => {
  if (result === "Baik") return "Good";
  if (result === "Cukup Baik") return "Fair";
  if (result === "Buruk") return "Poor";
  if (result === "Mati") return "Off";
  return NO_QUALITY_DATA;
};

/** Sort position of a category: No Data first, then Off, Poor, Fair, Good (worst first). */
export const QUALITY_SORT_RANK: Record<string, number> = { "No Data": 0, Off: 1, Poor: 2, Fair: 3, Good: 4 };
