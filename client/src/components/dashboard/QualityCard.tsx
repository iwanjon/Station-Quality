import { memo } from "react";
import dayjs from "dayjs";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { Link } from "react-router-dom";
import { InfoCard } from "./InfoCard";
import { DataSourceBadge } from "../DataSourceBadge";
import type { DataSource } from "../../utilities/dataSource";
import { QUALITY_CATEGORIES } from "./qualityCategory";

export const QualityCard = memo(({
  qualityPieData,
  selectedDate,
  dataSource,
  isHistoricalLoading,
  selected,
  onSelect,
}: {
  qualityPieData: { name: string; value: number }[];
  selectedDate: Date;
  /** Fresh, cache or backup; a backup can describe an earlier day than `selectedDate`. */
  dataSource?: DataSource | null;
  isHistoricalLoading: boolean;
  /** Category the table is filtered by, if any. */
  selected?: string | null;
  /** Called with a category key when a slice or legend row is clicked. */
  onSelect?: (key: string) => void;
}) => {
  return (
    <InfoCard title="Data Quality" headerNote="Seismometer only (current version)" className="min-h-[340px]">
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
                  style={{ cursor: onSelect ? "pointer" : undefined }}
                  onClick={(slice) => {
                    if (slice?.name !== undefined) onSelect?.(String(slice.name));
                  }}
                >
                  {qualityPieData.map((entry, idx) => (
                    <Cell
                      key={`cell-q-${idx}`}
                      fill={
                        QUALITY_CATEGORIES.find((item) => item.key === entry.name)?.color ??
                        QUALITY_CATEGORIES[QUALITY_CATEGORIES.length - 1].color
                      }
                      fillOpacity={selected && selected !== entry.name ? 0.3 : 1}
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Quality Legend and Counts */}
          <div className="flex flex-col justify-center border-t border-gray-200 pt-2 md:border-t-0 md:border-l md:pt-0 md:pl-3">
            {QUALITY_CATEGORIES.map((item) => {
              const count =
                qualityPieData.find(
                  (entry) => entry.name === item.key
                )?.value ?? 0;
              const isSelected = selected === item.key;

              return (
                <button
                  type="button"
                  key={item.key}
                  onClick={() => onSelect?.(item.key)}
                  aria-pressed={isSelected}
                  title="Click to filter the table"
                  className={`flex w-full items-center justify-between gap-2 border-b border-gray-100 py-2 text-left last:border-b-0 hover:bg-gray-50 ${
                    isSelected ? "bg-blue-50 font-semibold" : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs text-gray-700">
                      {item.key}
                    </span>
                  </div>

                  <span className="text-xs font-semibold tabular-nums text-gray-900">
                    {count.toLocaleString("en-US")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Date and Details */}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-gray-500">
            {isHistoricalLoading
              ? "Loading quality..."
              : `Data for ${dayjs(dataSource?.dataDate ?? selectedDate).format("DD MMM YYYY")}`}
            {!isHistoricalLoading && <DataSourceBadge source={dataSource} className="text-[10px]" />}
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
