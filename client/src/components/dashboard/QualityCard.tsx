import { memo } from "react";
import dayjs from "dayjs";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { Link } from "react-router-dom";
import { InfoCard } from "./InfoCard";
import { STATUS_COLORS } from "../../utilities/statusColors";

const QUALITY_COLORS = [STATUS_COLORS.green, STATUS_COLORS.orange, STATUS_COLORS.red, STATUS_COLORS.grey];

const QUALITY_LABELS = [
  { label: "GOOD", color: STATUS_COLORS.green },
  { label: "FAIR", color: STATUS_COLORS.orange },
  { label: "POOR", color: STATUS_COLORS.red },
  { label: "NO DATA", color: STATUS_COLORS.grey },
];

export const QualityCard = memo(({
  qualityPieData,
  selectedDate,
  isHistoricalLoading,
}: {
  qualityPieData: { name: string; value: number }[];
  selectedDate: Date;
  isHistoricalLoading: boolean;
}) => {
  return (
    <InfoCard title="Quality" className="min-h-[340px]">
      <div className="flex flex-1 min-w-0 flex-col w-full">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.1fr)_minmax(140px,0.9fr)] gap-2 flex-1 items-stretch">
          {/* Quality Pie Chart */}
          <div className="w-full min-w-0 h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart
                margin={{ top: 12, right: 12, bottom: 12, left: 12 }}
              >
                <Pie
                  data={qualityPieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius="52%"
                  label
                  isAnimationActive={false}
                >
                  {qualityPieData.map((entry, idx) => (
                    <Cell
                      key={`cell-q-${idx}`}
                      fill={
                        QUALITY_LABELS.find(
                          (item) => item.label === entry.name
                        )?.color ??
                        QUALITY_COLORS[idx % QUALITY_COLORS.length]
                      }
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Quality Legend and Counts */}
          <div className="flex flex-col justify-center border-t border-gray-200 pt-2 md:border-t-0 md:border-l md:pt-0 md:pl-3">
            {QUALITY_LABELS.map((item) => {
              const count =
                qualityPieData.find(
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
              ? "Loading quality..."
              : `Data for ${dayjs(selectedDate).format("DD MMM YYYY")}`}
          </span>

          <Link
            to="/station-quality"
            className="shrink-0 text-xs text-blue-600 hover:underline"
          >
            Details...
          </Link>
        </div>
      </div>
    </InfoCard>
  );
});
