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

  if (value >= 97) {
    return {
      bgClass: "bg-green-600",
      textClass: "text-white font-semibold",
      label: displayLabel,
      tooltipText: `${value.toFixed(2)}% (Sangat Baik)`,
    };
  } else if (value >= 90) {
    return {
      bgClass: "bg-yellow-400",
      textClass: "text-gray-900 font-bold", // High-contrast dark text on yellow
      label: displayLabel,
      tooltipText: `${value.toFixed(2)}% (Baik)`,
    };
  } else if (value >= 50) {
    return {
      bgClass: "bg-orange-500",
      textClass: "text-white font-semibold",
      label: displayLabel,
      tooltipText: `${value.toFixed(2)}% (Kurang Baik)`,
    };
  } else {
    return {
      bgClass: "bg-red-500",
      textClass: "text-white font-semibold",
      label: displayLabel,
      tooltipText: `${value.toFixed(2)}% (Buruk)`,
    };
  }
}
