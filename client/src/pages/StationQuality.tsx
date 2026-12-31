import { selectedOptions, type FilterValues } from "../utilities/filterValues";
import { useEffect, useState, useMemo } from "react";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import MainLayout from "../layouts/MainLayout.tsx";
import DataTable from "../components/DataTable.tsx";
import TableFilters from "../components/TableFilters";
import type { FilterConfig } from "../components/TableFilters";
import type { ColumnDef } from "@tanstack/react-table";
import { MapContainer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import CardContainer from "../components/Card.tsx";
import { Link } from "react-router-dom";
import axiosServer from "../utilities/AxiosServer.tsx";
import StatusBadge from "../components/StatusBadge";
import dayjs from "dayjs";
import { SITE_QUALITY_MAP, getSiteQualityBadgeStyle } from "../utilities/siteQuality";
import { triangleIcon } from "../utilities/mapIcons";
import { MapResizeHandler } from "../components/map/MapResizeHandler";
import { type QCSummary, type StationDataComplete, type StationMetadata } from "../components/station-quality/types";
import { getColorByResult } from "../components/station-quality/status";
import { MapLegend } from "../components/station-quality/MapLegend";
import { QualityDonutChart } from "../components/station-quality/QualityDonutChart";
import { downloadCsv } from "../utilities/download";
import { OsmTileLayer } from "../components/map/OsmTileLayer";
import { DROPDOWN_OPTIONS } from "../config/dropdownOptions";
import { DataSourceBadge } from "../components/DataSourceBadge";
import { SummaryStatusNote } from "../components/station-quality/SummaryStatusNote";
import { readDataSource, isBackup, type DataSource } from "../utilities/dataSource";

ChartJS.register(ArcElement, Tooltip, Legend);

// Stations listed when the page opens; dismantled ones only through the Status filter
const DEFAULT_FILTERS: FilterValues = { status: ["aktif", "nonaktif"] };

const StationQuality = () => {
  const [stationData, setStationData] = useState<StationMetadata[]>([]);
  const [qcSummaryData, setQcSummaryData] = useState<QCSummary[]>([]);
  // Fresh, cache or backup (the upstream API is off or has no data for the date yet).
  const [summarySource, setSummarySource] = useState<DataSource | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [siteQualityMap, setSiteQualityMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<FilterValues>(DEFAULT_FILTERS);
  const [filterConfig, setFilterConfig] = useState<Record<string, FilterConfig>>({});
  const [globalFilter, setGlobalFilter] = useState<string>("");

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    // Default to yesterday
    return dayjs().subtract(1, 'day').format('YYYY-MM-DD');
  });
  const [summaryLoading, setSummaryLoading] = useState<boolean>(false);
  const [chartVisible, setChartVisible] = useState(true);

  const fetchStationMetadata = async () => {
    try {
      setLoading(true);
      // Every station, whatever its status; the Status filter narrows the list.
      const response = await axiosServer.get("/api/stasiun/public");
      setStationData(response.data);
    } catch (error) {
      console.error("Error fetching station data:", error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch QC summary data for selected date
  const fetchQCSummary = async (dateStr: string) => {
    try {
      setSummaryLoading(true);
      const response = await axiosServer.get(`/api/qc/summary/${dateStr}`);
      setQcSummaryData(response.data || []);
      setSummarySource(readDataSource(response.headers));
      setSummaryFailed(false);
    } catch (error) {
      console.error("Error fetching QC summary data:", error);
      setQcSummaryData([]);
      setSummarySource(null);
      setSummaryFailed(true);
    } finally {
      setSummaryLoading(false);
    }
  };

  const fetchAllSiteQuality = async (stationCodes: string[]) => {
    const map: Record<string, string> = {};
    if (stationCodes.length === 0) return;

    await Promise.all(
      stationCodes.map(async (code) => {
        try {
          const res = await axiosServer.get(`/api/qc/site/detail/${code}`);
          if (res.data && res.data[0] && res.data[0].site_quality) {
            map[code] = res.data[0].site_quality;
          } else {
             map[code] = "-";
          }
        } catch {
          map[code] = "-";
        }
      })
    );
    setSiteQualityMap(map);
  };

  useEffect(() => {
    const savedFilters = localStorage.getItem('stationQualityFilters');
    // Filters saved by older versions have no status: keep the default for it
    if (savedFilters) setFilters({ ...DEFAULT_FILTERS, ...JSON.parse(savedFilters) });
    fetchStationMetadata();
  }, []);

  // Re-fetch QC summary whenever the selected date changes
  useEffect(() => {
    fetchQCSummary(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    if (stationData.length > 0) {
      const codes = stationData.map(s => s.kode_stasiun);
      fetchAllSiteQuality(codes);
    }
  }, [stationData]);

  // --- CORE DATA MERGING (Standardized to Indonesian, No Data -> Mati) ---
  const allMergedData = useMemo<StationDataComplete[]>(() => {
    if (stationData.length === 0) return [];

    const summaryMap = new Map(qcSummaryData.map(item => [item.code, item]));

    return stationData.map(station => {
      const summary = summaryMap.get(station.kode_stasiun);
      const rawSiteQ = siteQualityMap[station.kode_stasiun] ?? "-";
      // Map Site Quality values from English to standardized Indonesian
      const siteQ = SITE_QUALITY_MAP[rawSiteQ] || rawSiteQ || "-";

      const rawResult = summary ? summary.result : (station.result || "Mati");
      // Map empty or "No Data" status to "Mati"
      const mappedResult = (!rawResult || rawResult === "No Data") ? "Mati" : rawResult;

      return {
        ...station,
        quality_percentage: summary ? summary.quality_percentage : null,
        result: mappedResult,
        site_quality: siteQ,
      };
    });
  }, [stationData, qcSummaryData, siteQualityMap]);

  // --- FILTER CONFIG ---
  useEffect(() => {
    if (allMergedData.length > 0) {
      const getUniqueOptions = (key: keyof StationDataComplete): string[] => {
        const allValues = allMergedData.map(item => String(item[key] || ""));
        return [...new Set(allValues)].filter(v => v !== "" && v !== "null").sort();
      };

      // Order Site Quality logically from highest to lowest quality
      const getSiteQualityOptions = (): string[] => {
        const present = new Set(allMergedData.map(item => item.site_quality));
        const preferredOrder = ["Sangat Baik", "Baik", "Cukup Baik", "Buruk", "-"];
        const ordered = preferredOrder.filter(opt => present.has(opt));
        present.forEach(opt => {
          if (opt && !ordered.includes(opt)) ordered.push(opt);
        });
        return ordered;
      };

      // Station status in the order of the station form: aktif, nonaktif, dismantled
      const getStatusOptions = (): string[] => {
        const known = DROPDOWN_OPTIONS.status.map(option => option.value as string);
        const present = getUniqueOptions("status");
        return [
          ...known.filter(value => present.includes(value)),
          ...present.filter(value => !known.includes(value)),
        ];
      };

      const dynamicFilterConfig: Record<string, FilterConfig> = {
        status: { label: "Status", type: "multi", options: getStatusOptions() },
        prioritas: { label: "Prioritas", type: "multi", options: getUniqueOptions("prioritas") },
        upt_penanggung_jawab: { label: "UPT", type: "multi", options: getUniqueOptions("upt_penanggung_jawab") },
        jaringan: { label: "Jaringan", type: "multi", options: getUniqueOptions("jaringan") },
        provinsi: { label: "Provinsi", type: "multi", options: getUniqueOptions("provinsi") },
        result: { label: "Kualitas Data", type: "multi", options: getUniqueOptions("result") },
        site_quality: { label: "Kualitas Site", type: "multi", options: getSiteQualityOptions() },
      };

      setFilterConfig(dynamicFilterConfig);
    }
  }, [allMergedData]);

  // --- FILTERING ---
  const filteredData = useMemo(() => {
    const activeFilterKeys = Object.keys(filters).filter(key => selectedOptions(filters[key]).length > 0);
    let dataSource = allMergedData;

    if (activeFilterKeys.length > 0) {
      dataSource = dataSource.filter(station =>
        activeFilterKeys.every(key => {
           const val = String(station[key as keyof StationDataComplete]);
           return selectedOptions(filters[key]).includes(val);
        })
      );
    }

    if (globalFilter && globalFilter.trim() !== "") {
      const search = globalFilter.toLowerCase();
      dataSource = dataSource.filter(station =>
        Object.values(station).join(" ").toLowerCase().includes(search)
      );
    }
    return dataSource;
  }, [allMergedData, filters, globalFilter]);

  const stationPositions = useMemo(() => {
    return filteredData
      .filter((s) => s.lintang && s.bujur)
      .map((s) => ({
        name: s.kode_stasiun ?? "Unknown",
        coords: [s.lintang, s.bujur] as [number, number],
        data: s,
      }));
  }, [filteredData]);

  const handleDownloadCSV = () => {
    if (filteredData.length === 0) return;

    const formattedDate = dayjs(selectedDate).format('YYYY-MM-DD');
    const dataToDownload = filteredData.map(item => ({
      ...item,
      tanggal: formattedDate,
      summary_kualitas: item.result,
      persentase_kualitas: item.quality_percentage !== null ? `${item.quality_percentage.toFixed(1)}%` : 'N/A',
      site_quality: item.site_quality
    }));

    const headers = Object.keys(dataToDownload[0]).join(",");
    const csvContent = headers + "\n" + dataToDownload.map((row) =>
      Object.values(row)
        .map((val) => (typeof val === "string" ? `"${val.replace(/"/g, '""')}"` : val))
        .join(",")
    ).join("\n");

    downloadCsv(csvContent, `station_quality_${formattedDate}.csv`);
  };

  const columns: ColumnDef<StationDataComplete>[] = [
    // Dynamic sequential row number that resets from 1 on filter and supports sorting
    {
      id: "no",
      header: "No",
      size: 50,
      accessorFn: (row) => row.stasiun_id,
      cell: ({ row, table }) => {
        const { pageIndex, pageSize } = table.getState().pagination;
        return pageIndex * pageSize + row.index + 1;
      },
    },
    { accessorKey: "kode_stasiun", header: "Kode Stasiun", size: 110 },
    { accessorKey: "lokasi", header: "Lokasi", size: 220 },
    { accessorKey: "provinsi", header: "Provinsi", size: 140 },
    { accessorKey: "jaringan", header: "Jaringan", size: 130 },
    { accessorKey: "prioritas", header: "Prioritas", size: 90 },
    { accessorKey: "upt_penanggung_jawab", header: "UPT", size: 160 },
    { accessorKey: "status", header: "Status", size: 100 },
    {
      accessorKey: "result",
      id: "result",
      header: "Kualitas Data",
      size: 140,
      cell: ({ row }) => {
        const result = row.original.result;
        let label = "Mati";
        if (result === "Baik") label = "Baik";
        else if (result === "Cukup Baik") label = "Cukup Baik";
        else if (result === "Buruk") label = "Buruk";
        else if (result === "Mati" || result === "No Data" || !result) label = "Mati";
        else label = result;

        return (
          <div className="flex flex-col justify-center">
            <StatusBadge value={label} />
          </div>
        );
      },
    },
    {
      accessorKey: "site_quality",
      header: "Kualitas Site",
      size: 140,
      cell: ({ getValue }) => {
        const val = getValue<string>();
        const colorClass = getSiteQualityBadgeStyle(val);

        return (
          <span className={`block w-full py-1 rounded-sm text-[11px] font-bold text-center ${colorClass}`}>
            {val}
          </span>
        );
      },
    },
    {
      id: "detail",
      header: "Detail Stasiun",
      size: 100,
      cell: ({ row }) => (
        <Link
          to={`/station-daily/${row.original.kode_stasiun}`}
          className="text-blue-600 hover:underline text-sm font-medium"
        >
          Detail
        </Link>
      ),
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <MainLayout>
        <h1 className="text-left text-2xl font-bold mt-0 mb-2 ml-1">
          Stasiun Quality
        </h1>

        <CardContainer className="mb-4 p-3">
          <div className="mb-3 flex items-start justify-end gap-3">
            {!summaryLoading && isBackup(summarySource) && (
              <DataSourceBadge source={summarySource} detail className="mr-auto" />
            )}
            <button
              type="button"
              onClick={() => setChartVisible((prev) => !prev)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              {chartVisible ? "Sembunyikan Grafik" : "Tampilkan Grafik"}
            </button>
          </div>

          <div className="flex flex-col lg:flex-row gap-3">
            {chartVisible && (
              <div className="lg:w-1/4 w-full h-[405px] flex flex-col items-center justify-between p-2">
                <div className="w-full flex flex-col items-center">
                  <h2 className="text-base font-bold text-gray-800 mb-1 text-center">Ringkasan Status Stasiun</h2>

                  {/* Date Filter for QC Summary */}
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="text-xs font-medium text-gray-600 whitespace-nowrap">Tanggal:</span>
                    <input
                      type="date"
                      value={selectedDate}
                      max={dayjs().format("YYYY-MM-DD")}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="px-2 py-0.5 bg-blue-100 text-blue-800 text-xs font-semibold rounded border-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    />
                    {!summaryLoading && <DataSourceBadge source={summarySource} />}
                  </div>
                </div>

                <div className="w-full h-67.5 max-w-xs flex items-center justify-center">
                  {summaryLoading ? (
                    <div className="flex flex-col items-center justify-center text-xs text-gray-500 py-8">
                      <span className="animate-pulse">Memuat ringkasan kualitas...</span>
                    </div>
                  ) : (
                    /* Synchronized with active filters, table, and map data */
                    <QualityDonutChart data={filteredData} />
                  )}
                </div>

                {/* Which day the results are for and where they came from, or that there are none */}
                <div className="w-full max-w-xs min-h-13">
                  {!summaryLoading && (
                    <SummaryStatusNote
                      date={selectedDate}
                      source={summarySource}
                      failed={summaryFailed}
                      count={qcSummaryData.length}
                    />
                  )}
                </div>
              </div>
            )}

            <div
              className={`w-full h-[405px] relative ${chartVisible ? "lg:w-3/4" : "lg:w-full"}`}
            >
              {/* Initial map view: fractional zoom and balanced center covering all stations across Indonesia seamlessly */}
              <MapContainer
                center={[-2.4, 118.2]}
                zoom={4.65}
                zoomSnap={0.1}
                zoomDelta={0.5}
                className="w-full h-full rounded-lg"
              >
                <MapResizeHandler trigger={chartVisible} />
                <OsmTileLayer />
                {stationPositions.map((station, idx) => (
                  <Marker
                    key={idx}
                    position={station.coords}
                    icon={triangleIcon(getColorByResult(station.data.result))}
                  >
                    <Popup>
                      <b>Stasiun: {station.data.kode_stasiun}</b><br />
                      Status: {station.data.result}<br />
                      {station.data.quality_percentage !== null && `Kualitas: ${station.data.quality_percentage.toFixed(1)}%`}
                      <br />
                      <Link
                        to={`/station-daily/${station.data.kode_stasiun}`}
                        className="text-blue-600 hover:underline text-xs block mt-1 font-medium"
                      >
                        Detail Stasiun &rarr;
                      </Link>
                    </Popup>
                  </Marker>
                ))}
                <MapLegend />
              </MapContainer>
            </div>
          </div>
        </CardContainer>

        <CardContainer className="p-5">
          <div className="flex justify-between items-center mb-4">
            <TableFilters
              filters={filters}
              setFilters={setFilters}
              filterConfig={filterConfig}
            />
            <button
              onClick={handleDownloadCSV}
              className="bg-green-600 text-white rounded-lg px-3 py-2.5 hover:bg-green-700 transition duration-300 text-sm"
            >
              Ekspor CSV
            </button>
          </div>

          {loading && <p className="text-sm text-gray-500">Memuat data stasiun...</p>}
          {!loading && (
            <DataTable
              columns={columns}
              data={filteredData}
              globalFilter={globalFilter}
              setGlobalFilter={setGlobalFilter}
            />
          )}
        </CardContainer>
      </MainLayout>
    </div>
  );
};

export default StationQuality;
