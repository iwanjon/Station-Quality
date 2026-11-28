export const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

// Configuration for availability ranges, colors, and labels per BMKG mentor guidelines:
// - >= 97%: Sangat Baik (Hijau)
// - 90 - 97%: Baik (Kuning)
// - 50 - 89%: Kurang Baik (Oren)
// - < 50%: Buruk (Merah)
export const AVAILABILITY_CONFIG = {
  ranges: [
    {
      key: "≥ 97% (Sangat Baik)",
      label: "≥ 97% (Sangat Baik)",
      min: 97,
      max: 100,
      chartColor: "#16a34a",
      legendColor: "bg-green-600",
      tableColor: "text-green-600"
    },
    {
      key: "90 - 97% (Baik)",
      label: "90 - 97% (Baik)",
      min: 90,
      max: 96.9999,
      chartColor: "#eab308",
      legendColor: "bg-yellow-500",
      tableColor: "text-yellow-600"
    },
    {
      key: "50 - 89% (Kurang Baik)",
      label: "50 - 89% (Kurang Baik)",
      min: 50,
      max: 89.9999,
      chartColor: "#f97316",
      legendColor: "bg-orange-500",
      tableColor: "text-orange-500"
    },
    {
      key: "< 50% (Buruk)",
      label: "< 50% (Buruk)",
      min: 0,
      max: 49.9999,
      chartColor: "#ef4444",
      legendColor: "bg-red-500",
      tableColor: "text-red-500"
    }
  ]
};

// Helper function to get availability category for a single value
/** Range containing `value`. Missing values and gaps between ranges fall in the lowest range. */
export function findAvailabilityRange(value: number | null | undefined) {
  const { ranges } = AVAILABILITY_CONFIG;
  const fallback = ranges[ranges.length - 1];
  if (value === null || value === undefined || isNaN(value)) {
    return fallback;
  }
  return ranges.find((range) => value >= range.min && value <= range.max) ?? fallback;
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
