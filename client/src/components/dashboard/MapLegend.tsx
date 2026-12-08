import { type QCSummaryBase } from "./types";
import { parseLatencyToSeconds } from "../../utilities/latency";

export const MapLegend = ({ stationData, totalStationCount }: { stationData: QCSummaryBase[]; totalStationCount: number }) => {
  const countByCategory = {
    "<10s": 0,    // Green
    "<1m": 0,     // Yellow
    "<3m": 0,     // Orange
    "<30m": 0,    // Red
    ">30m": 0,     // Black
  };

  stationData.forEach((s) => {
    const latenciesInSeconds = [
      parseLatencyToSeconds(s.latencyStrings[0]),
      parseLatencyToSeconds(s.latencyStrings[1]),
      parseLatencyToSeconds(s.latencyStrings[2]),
    ];
    const validLatencies = latenciesInSeconds.filter((sec): sec is number => sec !== null);

    if (s.latencyStrings[0]?.toUpperCase() === "NA" || validLatencies.length === 0) {
      countByCategory[">30m"]++;
      return;
    }

    const minLatencySec = Math.min(...validLatencies);

    if (minLatencySec < 10) {
      countByCategory["<10s"]++;
    } else if (minLatencySec < 60) {
      countByCategory["<1m"]++;
    } else if (minLatencySec < 180) {
      countByCategory["<3m"]++;
    } else if (minLatencySec < 1800) {
      countByCategory["<30m"]++;
    } else {
      countByCategory[">30m"]++;
    }
  });

  const summary = [
    { label: "<10s", color: "bg-green-500", textColor: "text-green-600", count: countByCategory["<10s"] },
    { label: "<1m", color: "bg-yellow-400", textColor: "text-yellow-500", count: countByCategory["<1m"] },
    { label: "<3m", color: "bg-orange-400", textColor: "text-orange-500", count: countByCategory["<3m"] },
    { label: "<30m", color: "bg-red-500", textColor: "text-red-600", count: countByCategory["<30m"] },
    { label: ">30m", color: "bg-black", textColor: "text-black", count: countByCategory[">30m"] },
  ];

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
              className={`${item.color} h-2 rounded-sm`}
              style={{
                width: `${(item.count / maxCount) * 100}%`,
                minWidth: item.count > 0 ? "3px" : "0",
                transition: "width 0.3s ease-in-out",
              }}
            ></div>
            <span className={`text-[11px] font-bold justify-self-start ${item.textColor}`}>{item.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
