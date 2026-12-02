/**
 * The one palette for status colours (availability, latency, quality).
 * Same colour = same meaning on every page. The Tailwind classes used next to these
 * values (bg-green-600, bg-yellow-500, bg-orange-500, bg-red-500) are the same colours.
 */
export const STATUS_COLORS = {
  green: "#16a34a",
  yellow: "#eab308",
  orange: "#f97316",
  red: "#ef4444",
  grey: "#a3a3a3", // no data
  black: "#222222", // station off
} as const;
