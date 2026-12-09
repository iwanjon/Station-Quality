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
  slate: "#374151", // quality Mati (shown as Off): the colour the other pages already use
  purple: "#7c3aed", // a value that cannot be right (negative latency): check the station clock
} as const;

/** Text colour for a cell filled with `color`: black, except white on the dark colours (black, slate, purple). */
export const textColorOn = (color: string): string =>
  color === STATUS_COLORS.black || color === STATUS_COLORS.slate || color === STATUS_COLORS.purple
    ? "#ffffff"
    : "#111827";
