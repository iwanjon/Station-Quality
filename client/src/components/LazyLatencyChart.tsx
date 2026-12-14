// src/components/LazyLatencyChart.tsx
import { useState, useEffect } from "react";
import { useInView } from "react-intersection-observer";
import axiosServer from "../utilities/AxiosServer";
import dayjs from "dayjs";
import ChartSlide from "./ChartSlide";

// Tipe data yang dibutuhkan
type FormattedLatencyData = {
  date: string;
  latency: number | null;
};

const COMPONENTS = ["E", "N", "Z"];
const PREFIXES = ["SH", "BH", "HH"];

// Komponen Utama
const LazyLatencyChart = ({ stationCode }: { stationCode?: string }) => {
  const [latencyData, setLatencyData] = useState<Record<string, { channel: string, data: FormattedLatencyData[] }>>({});
  const [isLoading, setIsLoading] = useState(true);

  // --- STATE BARU UNTUK SKALA Y ---
  const [maxYScale, setMaxYScale] = useState<number>(600);

  const { ref, inView } = useInView({
    triggerOnce: true,
    threshold: 0.1,
  });

  useEffect(() => {
    const fetchLatencyData = async () => {
      if (!stationCode) { setIsLoading(false); return; }
      try {
        const allLatencyData: Record<string, { channel: string, data: FormattedLatencyData[] }> = {};

        // --- VARIABEL UNTUK MENYIMPAN NILAI TERTINGGI DARI SEMUA CHANNEL ---
        let globalMaxLatency = 0;

        const fetchPromises = COMPONENTS.map(async (comp) => {
          let finalChannel = `SH${comp}`;
          let finalData: FormattedLatencyData[] = [];

          for (const prefix of PREFIXES) {
            const targetChannel = `${prefix}${comp}`;
            try {
              const response = await axiosServer.get(`/api/metadata/latency/${stationCode}/${targetChannel}`);
              const rawData = response.data;

              if (rawData && Object.keys(rawData).length > 0) {
                finalChannel = targetChannel;
                finalData = Object.entries(rawData)
                  .sort((a, b) => new Date(a[0]).getTime() - new Date(b[0]).getTime())
                  .map(([ts, val]) => {
                    const parsedLatency = val === null || val === undefined ? null : (val as number);

                    // Cek dan update nilai globalMaxLatency jika data ini lebih tinggi
                    if (parsedLatency !== null && parsedLatency > globalMaxLatency) {
                      globalMaxLatency = parsedLatency;
                    }

                    return {
                      date: dayjs(ts).format('YYYY-MM-DD HH:mm'),
                      latency: parsedLatency,
                    };
                  });
                break;
              }
            } catch {
              // Abaikan error dan coba prefix selanjutnya
            }
          }

          allLatencyData[comp] = { channel: finalChannel, data: finalData };
        });

        await Promise.all(fetchPromises);
        setLatencyData(allLatencyData);

        // --- HITUNG SKALA Y DINAMIS ---
        // Karena kita ingin nilai tertinggi (globalMax) berada di 80% tinggi chart,
        // Kita bagi max value dengan 0.8.
        // Fallback ke 10 jika datanya 0 agar chart tidak error (domain: [0, 0])
        const calculatedMaxY = globalMaxLatency > 0 ? Math.ceil(globalMaxLatency / 0.8) : 10;

        setMaxYScale(calculatedMaxY);

      } catch (err) {
        console.error("Error fetching latency data:", err);
      } finally {
        setIsLoading(false);
      }
    };

    if (inView && isLoading) {
      fetchLatencyData();
    }
  }, [inView, stationCode, isLoading]);

  const xAxisConfig = {
    tickFormatter: (tickItem: string) => dayjs(tickItem).format("DD-MMM"),
    angle: -45,
    textAnchor: "end",
    height: 50,
    interval: 'preserveStartEnd',
  } as const;

  return (
    <div ref={ref} className="bg-white p-3 rounded-xl shadow mb-4">
      <h2 className="text-lg font-bold mb-2 text-gray-800">Latency per Channel</h2>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {isLoading
          ? Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="rounded-lg bg-gray-100 h-[180px] flex items-center justify-center text-gray-500 font-medium text-xs">
                Memuat data latensi...
              </div>
            ))
          : COMPONENTS.map((comp, idx) => {
              const channelInfo = latencyData[comp] || { channel: `SH${comp}`, data: [] };
              return (
                <div key={comp}>
                  <ChartSlide
                    channel={channelInfo.channel}
                    titlePrefix="Latency"
                    data={channelInfo.data}
                    lines={[{ dataKey: "latency", stroke: ["#8b5cf6", "#ec4899", "#f97316"][idx] }]}

                    // --- APPLY SKALA Y YANG SAMA KE SEMUA CHART ---
                    yAxisProps={{ domain: [0, maxYScale] }}

                    referenceLines={[{ y: 180, label: "", stroke: "black" }]}
                    height={180}
                    xAxisProps={xAxisConfig}
                  />
                </div>
              );
            })}
      </div>
    </div>
  );
};

export default LazyLatencyChart;
