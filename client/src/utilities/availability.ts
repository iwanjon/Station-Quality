import { STATUS_COLORS } from "./statusColors";

export const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

/**
 * The availability bands. This is the only place the numbers are defined: the Dashboard, the
 * availability pages and the heatmap all read it. Per BMKG mentor guidelines:
 * - >= 97%: Sangat Baik (Hijau)
 * - 90 - 97%: Baik (Kuning)
 * - 50 - 89%: Kurang Baik (Oren)
 * - < 50%: Buruk (Merah)
 *
 * Ordered from the highest band down. A value belongs to the first band whose `min` it reaches,
 * so there are no gaps between bands. Tailwind needs full class names, so the classes are listed here.
 */
export const AVAILABILITY_CONFIG = {
  ranges: [
    {
      key: "≥ 97% (Sangat Baik)",
      label: "≥ 97% (Sangat Baik)",
      shortLabel: "≥ 97%",
      quality: "Sangat Baik",
      min: 97,
      chartColor: STATUS_COLORS.green,
      legendColor: "bg-green-600",
      tableColor: "text-green-600",
      cellColor: "bg-green-600",
      cellText: "text-white font-semibold"
    },
    {
      key: "90 - 97% (Baik)",
      label: "90 - 97% (Baik)",
      shortLabel: "90 - 97%",
      quality: "Baik",
      min: 90,
      chartColor: STATUS_COLORS.yellow,
      legendColor: "bg-yellow-500",
      tableColor: "text-yellow-600",
      cellColor: "bg-yellow-400",
      cellText: "text-gray-900 font-bold" // high-contrast dark text on yellow
    },
    {
      key: "50 - 89% (Kurang Baik)",
      label: "50 - 89% (Kurang Baik)",
      shortLabel: "50 - 89%",
      quality: "Kurang Baik",
      min: 50,
      chartColor: STATUS_COLORS.orange,
      legendColor: "bg-orange-500",
      tableColor: "text-orange-500",
      cellColor: "bg-orange-500",
      cellText: "text-white font-semibold"
    },
    {
      key: "< 50% (Buruk)",
      label: "< 50% (Buruk)",
      shortLabel: "< 50%",
      quality: "Buruk",
      min: 0,
      chartColor: STATUS_COLORS.red,
      legendColor: "bg-red-500",
      tableColor: "text-red-500",
      cellColor: "bg-red-500",
      cellText: "text-white font-semibold"
    }
  ]
};

/** Stations with no availability value. Not a band: it is never counted as "Buruk" by the Dashboard. */
export const NO_DATA_RANGE = {
  key: "No Data",
  label: "Tidak ada data",
  shortLabel: "No Data",
  chartColor: STATUS_COLORS.grey,
};

// Helper function to get availability category for a single value
/** Range containing `value`. Missing values fall in the lowest range (the Dashboard checks for them first). */
export function findAvailabilityRange(value: number | null | undefined) {
  const { ranges } = AVAILABILITY_CONFIG;
  const fallback = ranges[ranges.length - 1];
  if (value === null || value === undefined || isNaN(value)) {
    return fallback;
  }
  return ranges.find((range) => value >= range.min) ?? fallback;
}

export function getAvailabilityCategoryForValue(value: number | null): string {
  return findAvailabilityRange(value).key;
}

// Compute the arithmetic mean of the given values, ignoring null/undefined/NaN entries.
export function computeRowAverage(values: (number | null | undefined)[]): number | null {
  const valid = values.filter(
    (value): value is number =>
      value !== null && value !== undefined && !isNaN(Number(value))
  );
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + Number(value), 0) / valid.length;
}
