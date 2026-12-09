import { findAvailabilityRange } from "../../utilities/availability";

// Helper function for full-cell heatmap background and high-contrast typography
export interface HeatmapCellProps {
  bgClass: string;
  textClass: string;
  label: string;
  tooltipText: string;
}

export function getHeatmapCellProps(
  value: number | null | undefined,
  showDecimals: boolean = false
): HeatmapCellProps {
  if (value === null || value === undefined || isNaN(value)) {
    return {
      bgClass: "bg-gray-100",
      textClass: "text-gray-400 font-normal",
      label: "-",
      tooltipText: "Tidak ada data",
    };
  }

  const displayLabel = showDecimals
    ? `${value.toFixed(2)}%`
    : `${Math.floor(value)}%`;

  // The bands and their colours are defined once, in utilities/availability.ts.
  const range = findAvailabilityRange(value);

  return {
    bgClass: range.cellColor,
    textClass: range.cellText,
    label: displayLabel,
    tooltipText: `${value.toFixed(2)}% (${range.quality})`,
  };
}
