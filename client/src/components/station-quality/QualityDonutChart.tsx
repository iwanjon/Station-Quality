import { useMemo, useRef } from "react";
import { Doughnut } from "react-chartjs-2";
import { type StationDataComplete } from "./types";
import { STATUS_CONFIG } from "./status";
import { NO_DATA_LABEL } from "../../utilities/qualityLabels";

// [FIXED COMPONENT]
// 1. Added useMemo for 'dataForChart' to stabilize the object reference.
// 2. Added useMemo for 'options'.
// 3. Added a safety check for empty data to prevent initial render crashes.
export const QualityDonutChart = ({ data }: { data: StationDataComplete[] }) => {
  const chartData = useMemo(() => {
    // Categories standardized to Indonesian
    const categories: { [key: string]: { count: number; color: string } } = {
      "BAIK": { count: 0, color: STATUS_CONFIG["Baik"].color },
      "CUKUP BAIK": { count: 0, color: STATUS_CONFIG["Cukup Baik"].color },
      "BURUK": { count: 0, color: STATUS_CONFIG["Buruk"].color },
      "MATI": { count: 0, color: STATUS_CONFIG["Mati"].color },
      [NO_DATA_LABEL.toUpperCase()]: { count: 0, color: STATUS_CONFIG[NO_DATA_LABEL].color },
    };

    if (!data) return [];

    data.forEach(station => {
      const r = station.result;
      if (r === "Baik") categories["BAIK"].count++;
      else if (r === "Cukup Baik") categories["CUKUP BAIK"].count++;
      else if (r === "Buruk") categories["BURUK"].count++;
      else if (r === "Mati") categories["MATI"].count++;
      else categories[NO_DATA_LABEL.toUpperCase()].count++;
    });

    // "Tidak Ada Data" is listed only when some station has no result, as on most days there is none.
    return Object.entries(categories)
      .filter(([label, { count }]) => count > 0 || label !== NO_DATA_LABEL.toUpperCase())
      .map(([label, { count, color }]) => ({
      label: `${label} (${count})`,
      count,
      color,
    }));
  }, [data]);

  const totalCount = useMemo(() => {
    if (!data) return 0;
    return data.length;
  }, [data]);

  const totalCountRef = useRef(totalCount);
  totalCountRef.current = totalCount;

  const dataForChart = useMemo(() => ({
    labels: chartData.map(d => d.label),
    datasets: [
      {
        label: 'Jumlah Stasiun',
        data: chartData.map(d => d.count),
        backgroundColor: chartData.map(d => d.color),
        borderColor: '#ffffff',
        borderWidth: 2,
      },
    ],
  }), [chartData]);

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '70%',
    plugins: {
      legend: { position: 'bottom' as const, labels: { boxWidth: 15, padding: 15 } },
    },
  }), []);

  // Plugin to render center total station count and description label dynamically
  const centerTextPlugin = useMemo(() => ({
    id: 'centerText',
    afterDatasetsDraw: (chart: any) => {
      const { ctx } = chart;
      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data || !meta.data.length || !meta.data[0]) return;

      const { x, y } = meta.data[0];
      if (typeof x !== 'number' || typeof y !== 'number') return;

      // Calculate total count directly from active chart dataset to avoid stale closure
      const dataset = chart.data?.datasets?.[0];
      const activeTotal: number =
        dataset && Array.isArray(dataset.data)
          ? dataset.data.reduce(
              (sum: number, val: any) => sum + (Number(val) || 0),
              0
            )
          : totalCountRef.current;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 1. Render active filtered total station count
      ctx.font = 'bold 28px Montserrat, sans-serif';
      ctx.fillStyle = '#1e293b'; // slate-800
      ctx.fillText(activeTotal.toLocaleString('id-ID'), x, y - 7);

      // 2. Render descriptive label
      ctx.font = '600 11px Montserrat, sans-serif';
      ctx.fillStyle = '#64748b'; // slate-500
      ctx.fillText('Total Stasiun', x, y + 14);

      ctx.restore();
    },
  }), []);

  // Fallback guard when no data matches active filter or data is empty
  if (!data || data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400 text-xs text-center p-4">
        <p className="font-semibold text-gray-500 mb-1">Tidak Ada Data</p>
        <p>Tidak ada stasiun yang sesuai dengan filter.</p>
      </div>
    );
  }

  return <Doughnut data={dataForChart} options={options} plugins={[centerTextPlugin]} />;
};
