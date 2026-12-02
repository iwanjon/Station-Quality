import { type QCSummaryBase } from "./types";
import { LATENCY_BANDS, getLatencyBand } from "../../utilities/latency";

export const MapLegend = ({ stationData, totalStationCount }: { stationData: QCSummaryBase[]; totalStationCount: number }) => {
  // Same bands and colours as the map triangles (utilities/latency.ts).
  const counts: Record<string, number> = Object.fromEntries(LATENCY_BANDS.map((band) => [band.key, 0]));
  stationData.forEach((s) => {
    counts[getLatencyBand(s).key]++;
  });

  const summary = LATENCY_BANDS.map((band) => ({
    label: band.key,
    color: band.color,
    count: counts[band.key],
  }));

  const maxCount = Math.max(...summary.map((s) => s.count), 1);

  return (
    <div className="absolute bottom-3 left-3 bg-white/70 p-2 rounded-lg shadow w-44 z-[10]" style={{ fontSize: "11px" }}>
      <div className="font-semibold text-gray-800 mb-0.5" style={{ fontSize: "12px" }}>Latency Summary</div>
      <div className="mb-1 text-[10px]">
        <span className="font-bold">Total:</span> {totalStationCount}
      </div>
      <div className="flex flex-col gap-1">
        {summary.map((item) => (
          <div key={item.label} className="grid grid-cols-[2.5rem_1fr_1.5rem] items-center gap-x-1">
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
          </div>
        ))}
      </div>
    </div>
  );
};
