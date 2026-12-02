import type { ReactNode } from "react";

/** A calm badge: a light tint with dark text. The text is always shown, so colour is never the only signal. */
export const SoftBadge = ({ background, color, label, title }: { background: string; color: string; label: string; title?: string }) => (
  <span
    title={title}
    style={{ backgroundColor: background, color }}
    className="inline-block min-w-[3.5rem] rounded-full px-3 py-0.5 text-xs font-semibold"
  >
    {label}
  </span>
);

/**
 * The availability as an amount: a bar filled to the percentage, in the colour of its band, and the
 * number. Every row has the same width, so the bars all start at the same place (left) and the
 * numbers all end at the same place (right), however many digits they have.
 */
export const AvailabilityBar = ({ value, color, title }: { value: number; color: string; title?: string }) => (
  <span title={title} className="inline-flex items-center gap-2 text-xs font-semibold tabular-nums">
    <span className="inline-block h-2 w-14 shrink-0 overflow-hidden rounded bg-gray-200">
      <span
        className="block h-full"
        style={{ width: `${Math.min(100, Math.max(value, 2))}%`, backgroundColor: color }}
      />
    </span>
    <span className="inline-block w-12 text-right">{value.toFixed(1)}%</span>
  </span>
);

/** A column title with a small second line (when the data is from, or "Live"). */
export const ColumnTitle = ({ title, subtitle }: { title: string; subtitle: ReactNode }) => (
  <span className="inline-block leading-tight">
    {title}
    <span className="block text-[10px] font-normal text-gray-500">{subtitle}</span>
  </span>
);

/** The green dot of "Live". */
export const LiveDot = () => (
  <span className="mr-1 inline-block h-[7px] w-[7px] rounded-full bg-green-600 align-middle" aria-hidden="true" />
);
