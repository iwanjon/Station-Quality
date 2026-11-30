import { memo } from "react";
import dayjs from "dayjs";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { Link } from "react-router-dom";
import { InfoCard } from "./InfoCard";

const AVAILABILITY_COLOR_MAP: Record<string, string> = {
  ">97%": "#16a34a",
  "90-97%": "#facc15",
  "1-89%": "#fb923c",
  "0%": "#ef4444",
  "No Data": "#a3a3a3",
};

export const AvailabilityCard = memo(({
  availabilityPieData,
  selectedDate,
  isHistoricalLoading,
}: {
  availabilityPieData: { name: string; value: number }[];
  selectedDate: Date;
  isHistoricalLoading: boolean;
}) => {
  const legendItems = [
    { label: ">97%", color: AVAILABILITY_COLOR_MAP[">97%"] },
    { label: "90-97%", color: AVAILABILITY_COLOR_MAP["90-97%"] },
    { label: "1-89%", color: AVAILABILITY_COLOR_MAP["1-89%"] },
    { label: "0%", color: AVAILABILITY_COLOR_MAP["0%"] },
    { label: "No Data", color: AVAILABILITY_COLOR_MAP["No Data"] },
  ];

  return (
    <InfoCard title="Availability" className="min-h-[340px]">
      <div className="flex flex-1 min-w-0 flex-col w-full">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.1fr)_minmax(140px,0.9fr)] gap-2 flex-1 items-stretch">
          {/* Availability Pie Chart */}
          <div className="w-full min-w-0 h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart
                margin={{ top: 12, right: 12, bottom: 12, left: 12 }}
              >
                <Pie
                  data={availabilityPieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius="52%"
                  label
                  isAnimationActive={false}
                >
                  {availabilityPieData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={
                        AVAILABILITY_COLOR_MAP[entry.name] ??
                        "#a3a3a3"
                      }
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Availability Legend and Counts */}
          <div className="flex flex-col justify-center border-t border-gray-200 pt-2 md:border-t-0 md:border-l md:pt-0 md:pl-3">
            {legendItems.map((item) => {
              const count =
                availabilityPieData.find(
                  (entry) => entry.name === item.label
                )?.value ?? 0;

              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 border-b border-gray-100 py-2 last:border-b-0"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs text-gray-700">
                      {item.label}
                    </span>
                  </div>

                  <span className="text-xs font-semibold tabular-nums text-gray-900">
                    {count.toLocaleString("en-US")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Date and Details */}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
          <span className="text-[11px] text-gray-500">
            {isHistoricalLoading
              ? "Loading availability..."
              : `Data for ${dayjs(selectedDate).format("DD MMM YYYY")}`}
          </span>

          <Link
            to="/station-availability"
            className="shrink-0 text-xs text-blue-600 hover:underline"
          >
            Details...
          </Link>
        </div>
      </div>
    </InfoCard>
  );
});
