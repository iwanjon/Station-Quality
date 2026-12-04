import { type QCSummaryBase } from "./types";
import {
  LATENCY_BANDS,
  NEGATIVE_LATENCY_NOTE,
  SENSOR_LABELS,
  getLatencyBand,
  type SensorGroup,
} from "../../utilities/latency";

export const MapLegend = ({
  stationData,
  totalStationCount,
  selected,
  onSelect,
  dimmed = false,
  sensor = "seismometer",
}: {
  stationData: QCSummaryBase[];
  totalStationCount: number;
  /** Which sensor's latency is counted. */
  sensor?: SensorGroup;
  /** The data is old or not there yet: show the legend faded. */
  dimmed?: boolean;
  /** Latency band the table is filtered by, if any. */
  selected?: string | null;
  /** Called with a band key when a legend row is clicked. */
  onSelect?: (key: string) => void;
}) => {
  // Same bands and colours as the map triangles (utilities/latency.ts).
  const counts: Record<string, number> = Object.fromEntries(LATENCY_BANDS.map((band) => [band.key, 0]));
  stationData.forEach((s) => {
    counts[getLatencyBand(s, sensor).key]++;
  });

  const summary = LATENCY_BANDS.map((band) => ({
    key: band.key,
    label: band.label,
    color: band.color,
    count: counts[band.key],
    note: band.warning ? NEGATIVE_LATENCY_NOTE : undefined,
  }));

  const maxCount = Math.max(...summary.map((s) => s.count), 1);

  return (
    <div
      className={`absolute bottom-3 left-3 bg-white/70 p-2 rounded-lg shadow w-44 z-[10] ${dimmed ? "opacity-60" : ""}`}
      style={{ fontSize: "11px" }}
    >
      <div className="font-semibold text-gray-800 mb-0.5" style={{ fontSize: "12px" }}>
        Latency Summary
        <span className="block text-[10px] font-normal text-gray-600">{SENSOR_LABELS[sensor]}</span>
      </div>
      <div className="mb-1 text-[10px]">
        <span className="font-bold">Total:</span> {totalStationCount}
      </div>
      <div className="flex flex-col gap-1">
        {summary.map((item) => (
          <button
            type="button"
            key={item.key}
            onClick={() => onSelect?.(item.key)}
            aria-pressed={selected === item.key}
            title={item.note ?? "Click to filter the table"}
            className={`grid w-full grid-cols-[3rem_1fr_1.5rem] items-center gap-x-1 rounded text-left hover:bg-white ${
              selected === item.key ? "bg-blue-100 ring-1 ring-blue-400" : ""
            }`}
          >
            <span className="text-[10px] text-gray-600 font-medium">{item.label}</span>
            <div
              className="h-2 rounded-sm"
              style={{
                backgroundColor: item.color,
                width: `${(item.count / maxCount) * 100}%`,
                minWidth: item.count > 0 ? "3px" : "0",
                transition: "width 0.3s ease-in-out",
              }}
            ></div>
            <span className="text-[11px] font-bold justify-self-start" style={{ color: item.color }}>{item.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
