// // --- INTERFACES ---

// // --- MEMOIZED CARDS ---

// // --- DASHBOARD ---

import { useEffect, useState, useMemo } from "react";
import MainLayout from "../layouts/MainLayout";
import { MapContainer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import axiosServer from "../utilities/AxiosServer";
import dayjs from "dayjs";
import "react-datepicker/dist/react-datepicker.css";
import DataTable from "../components/DataTable";
import type { ColumnDef } from "@tanstack/react-table";
import { Download } from "lucide-react";
import ColumnVisibilityDropdown from "../components/shared/ColumnVisibilityDropdown";
import { type Stasiun } from "../types/station";
import { type TableStasiun, type SlmonMap, type SlmonFeatureCollection, type QCSummary, type StackedBarData } from "../components/dashboard/types";
import { triangleIcon } from "../utilities/mapIcons";
import { getTriangleColor, getLatencyBand } from "../utilities/latency";
import { getStatusTextEn } from "../utilities/qualityLabels";
import { MapLegend } from "../components/dashboard/MapLegend";
import { MetadataCard } from "../components/dashboard/MetadataCard";
import { AvailabilityCard } from "../components/dashboard/AvailabilityCard";
import { getAvailabilityCategory, AVAILABILITY_CATEGORY_KEYS } from "../components/dashboard/availabilityCategory";
import { QualityCard } from "../components/dashboard/QualityCard";
import { getColumnVisibilityOptions } from "../utilities/columnVisibility";
import { downloadCsv } from "../utilities/download";
import { toCsv } from "../utilities/csv";
import { OsmTileLayer } from "../components/map/OsmTileLayer";

// --- DASHBOARD ---

const Dashboard = () => {
  const [slmondatamap, setslmondatamap] = useState<SlmonMap[]>([]);
  const [, setCombinedData] = useState<QCSummary[]>([]);
  const [historicalQCData, setHistoricalQCData] = useState<
    Omit<QCSummary, "latencyStrings" | "primaryLatency" | "primaryColor">[]
  >([]);
  const [stationTableData, setStationTableData] = useState<Stasiun[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [, setTotalStationCount] = useState<number>(0);
  const [registeredCount, setRegisteredCount] = useState<number>(0);
  const [, setInactiveCount] = useState<number>(0);
  // Fetched but not displayed (finding C7).
  const [, setStackedBarData] = useState<StackedBarData[]>([]);

  const [availabilityData, setAvailabilityData] = useState<Record<string, any>>({});
  const [selectedDate] = useState<Date>(
    () => dayjs().subtract(1, "day").startOf("day").toDate()
  );

  const [isHistoricalLoading, setIsHistoricalLoading] = useState(true);
  const [, setHistoricalError] = useState<string | null>(null);
  const [, setHistoricalDataAvailable] = useState(true);

  // Shared Search State
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Columns Visibility State
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    jaringan: true,
    kode_stasiun: true,
    qc_result: true,
    quality_percentage: true,
    lokasi: true,
    provinsi: true,
    upt_penanggung_jawab: true,
    status: false,
    tahun_instalasi: true,
    lintang: false,
    bujur: false,
    prioritas: false,
    digitizer_komunikasi: false,
    status_accelerometer: false, // Map matching updated key
    accelerometer: true,         // Dynamic sensor name
    seismometer: true,           // Dynamic sensor name
  });

  const toggleColumnVisibility = (columnKey: string) => {
    setVisibleColumns(prev => ({
      ...prev,
      [columnKey]: !prev[columnKey]
    }));
  };

  const columns: ColumnDef<TableStasiun>[] = [
    { header: "Network", accessorKey: "jaringan", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Station Code", accessorKey: "kode_stasiun", enableSorting: true, cell: (info) => info.getValue() },
    {
      header: "Summary Quality",
      accessorKey: "qc_result",
      enableSorting: true,
      cell: (info) => {
        const val = info.getValue() as string | null;
        return getStatusTextEn(val);
      }
    },
    {
      header: "Quality",
      accessorKey: "quality_percentage",
      enableSorting: true,
      cell: (info) => {
        const val = info.getValue() as number | null;
        return val !== null && val !== undefined ? `${val.toFixed(1)}%` : "N/A";
      }
    },
    { header: "Accelerometer (Sensor)", accessorKey: "accelerometer", enableSorting: true, cell: (info) => info.getValue() || "-" },
    { header: "Seismometer (Sensor)", accessorKey: "seismometer", enableSorting: true, cell: (info) => info.getValue() || "-" },
    { header: "Location", accessorKey: "lokasi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Province", accessorKey: "provinsi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "UPT", accessorKey: "upt_penanggung_jawab", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Install Status", accessorKey: "status", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Priority", accessorKey: "prioritas", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Accel Status", accessorKey: "status_accelerometer", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Digi/Comm", accessorKey: "digitizer_komunikasi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Installation Year", accessorKey: "tahun_instalasi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Latitude", accessorKey: "lintang", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Longitude", accessorKey: "bujur", enableSorting: true, cell: (info) => info.getValue() },
  ];

  const visibleColumnsArray = columns.filter(column => {
    const key = (column as any).accessorKey;
    return key ? visibleColumns[key] : true;
  });

  const fetchHistoricalData = async (date: string) => {
    setIsHistoricalLoading(true);
    setHistoricalError(null);
    setHistoricalDataAvailable(true);

    try {
      const [qcResponse, availabilityResponse] = await Promise.all([
        axiosServer.get<
          Omit<
            QCSummary,
            "latencyStrings" | "primaryLatency" | "primaryColor"
          >[]
        >(`/api/qc/public/summary/${date}`),

        axiosServer.get("/api/availability/public", {
          params: {
            start_date: date,
            end_date: date,
          },
        }),
      ]);

      const qcData = qcResponse.data;
      const apiData = availabilityResponse.data?.data || {};

      if (!Array.isArray(qcData)) {
        throw new Error("Format respons QC tidak valid.");
      }

      setHistoricalQCData(qcData);

      setCombinedData(
        qcData.map((station) => ({
          ...station,
          latencyStrings: [],
          primaryLatency: null,
          primaryColor: "",
        }))
      );

      setAvailabilityData(
        apiData &&
          typeof apiData === "object" &&
          !Array.isArray(apiData)
          ? apiData
          : {}
      );

      const hasQCData = qcData.length > 0;
      const hasAvailabilityData =
        apiData &&
        typeof apiData === "object" &&
        Object.keys(apiData).length > 0;

      setHistoricalDataAvailable(
        hasQCData || Boolean(hasAvailabilityData)
      );

      if (!hasQCData && !hasAvailabilityData) {
        setHistoricalError(
          `Tidak ada data Quality maupun Availability untuk ${date}.`
        );
      }
    } catch (error) {
      console.error(
        `Gagal memuat data historis untuk ${date}:`,
        error
      );

      setHistoricalQCData([]);
      setCombinedData([]);
      setAvailabilityData({});
      setHistoricalDataAvailable(false);
      setHistoricalError(
        `Gagal memuat data untuk ${date}. Periksa koneksi atau coba lagi.`
      );
    } finally {
      setIsHistoricalLoading(false);
    }
  };

  useEffect(() => {
    const date = dayjs(selectedDate).format("YYYY-MM-DD");
    void fetchHistoricalData(date);
  }, [selectedDate]);

  useEffect(() => {
    let isMounted = true;

    const fetchStationTableData = async () => {
      try {
        // This list also carries the seismometer found in the station history.
        const response = await axiosServer.get<Stasiun[]>(
          "/api/stasiun/public/sensor"
        );

        if (!isMounted) return;

        // The Accelerometer column still shows the installed flag (docs/next-fixes.md).
        const stations = Array.isArray(response.data)
          ? response.data.map((station) => ({ ...station, accelerometer: station.status_accelerometer }))
          : [];

        setStationTableData(stations);
        setRegisteredCount(
          stations.filter((station) => station.status === "aktif").length
        );
        setInactiveCount(
          stations.filter((station) => station.status === "nonaktif").length
        );
      } catch (error) {
        console.error(
          "Error fetching station data for Dashboard:",
          error
        );
      }
    };

    void fetchStationTableData();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let isFirstRequest = true;

    const fetchSlmonData = async () => {
      try {
        const response = await axiosServer.get<SlmonFeatureCollection>(
          "/api/dashboard/slmon/laststatus"
        );

        if (!isMounted) return;

        const features = Array.isArray(response.data?.features)
          ? response.data.features
          : [];

        const qcByStation = new Map(
          historicalQCData.map((station) => [station.code, station])
        );

        const mappedData: SlmonMap[] = features.map((station) => {
          const code = station.properties.sta;
          const qc = qcByStation.get(code);

          const latencyStrings = [
            station.properties.latency1 || "N/A",
            station.properties.latency2 || "N/A",
            station.properties.latency3 || "N/A",
            station.properties.latency4 || "N/A",
            station.properties.latency5 || "N/A",
            station.properties.latency6 || "N/A",
          ];

          return {
            ...station,
            code,
            latencyStrings,
            quality_percentage: qc?.quality_percentage ?? null,
            result: qc?.result ?? null,
            site_quality: qc?.site_quality ?? null,
          };
        });

        setslmondatamap(mappedData);
        setTotalStationCount(features.length);
      } catch (error) {
        console.error("Gagal mengambil status SLMON:", error);
      } finally {
        if (isMounted && isFirstRequest) {
          setIsLoading(false);
          isFirstRequest = false;
        }
      }
    };

    void fetchSlmonData();

    const intervalId = setInterval(() => {
      void fetchSlmonData();
    }, 30000);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [historicalQCData]);

  useEffect(() => {
    const fetchStackedBarData = async () => {
      try {
        const res = await axiosServer.get<StackedBarData[]>('/api/latency/history/7days');
        const formattedData = res.data.map(item => ({
          ...item,
          date: dayjs(item.date).format('DD MMM')
        }));
        setStackedBarData(formattedData);
      } catch (error) {
        console.error('Gagal mengambil data untuk stacked bar chart:', error);
      }
    };

    fetchStackedBarData();
  }, []);

  const historicalQCDict = useMemo(() => {
    return new Map(
      historicalQCData.map((station) => [station.code, station])
    );
  }, [historicalQCData]);

  const augmentedTableData = useMemo<TableStasiun[]>(() => {
    return stationTableData.map((station) => {
      const qcData = historicalQCDict.get(station.kode_stasiun);

      return {
        ...station,
        qc_result: qcData?.result ?? null,
        quality_percentage: qcData?.quality_percentage ?? null,
      };
    });
  }, [stationTableData, historicalQCDict]);

  const filteredTableData = useMemo(() => {
    if (!searchTerm) return augmentedTableData;
    const searchLower = searchTerm.toLowerCase();

    return augmentedTableData.filter((station) => {
      const qcStatusText = getStatusTextEn(station.qc_result || null).toLowerCase();

      return (
        station.kode_stasiun?.toLowerCase().includes(searchLower) ||
        station.lokasi?.toLowerCase().includes(searchLower) ||
        station.provinsi?.toLowerCase().includes(searchLower) ||
        station.upt_penanggung_jawab?.toLowerCase().includes(searchLower) ||
        station.jaringan?.toLowerCase().includes(searchLower) ||
        station.prioritas?.toLowerCase().includes(searchLower) ||
        station.accelerometer?.toLowerCase().includes(searchLower) ||
        station.seismometer?.toLowerCase().includes(searchLower) ||
        qcStatusText.includes(searchLower)
      );
    });
  }, [augmentedTableData, searchTerm]);

  const qualityPieData = useMemo(() => {
    let good = 0;
    let fair = 0;
    let poor = 0;

    filteredTableData.forEach((station) => {
      if (station.qc_result === "Baik") {
        good++;
      } else if (station.qc_result === "Cukup Baik") {
        fair++;
      } else if (station.qc_result === "Buruk") {
        poor++;
      }
    });

    return [
      { name: "GOOD", value: good },
      { name: "FAIR", value: fair },
      { name: "POOR", value: poor },
      {
        name: "NO DATA",
        value: filteredTableData.length - good - fair - poor,
      },
    ];
  }, [filteredTableData]);

  const availabilityPieData = useMemo(() => {
    // Same bands as the availability pages, plus "No Data" (utilities/availability.ts).
    const categories: Record<string, number> = Object.fromEntries(
      AVAILABILITY_CATEGORY_KEYS.map((key) => [key, 0])
    );

    filteredTableData.forEach((station) => {
      const records = availabilityData[station.kode_stasiun];
      const firstRecord =
        Array.isArray(records) && records.length > 0
          ? records[0]
          : null;
      const availability = firstRecord?.availability;

      const category = getAvailabilityCategory(
        typeof availability === "number" ? availability : null
      );

      categories[category] += 1;
    });

    return Object.entries(categories)
      .filter(([_, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [availabilityData, filteredTableData]);

  const filteredMapData = useMemo(() => {
    if (!searchTerm) return slmondatamap;

    const validCodesSet = new Set(filteredTableData.map(t => t.kode_stasiun));
    const searchLower = searchTerm.toLowerCase();

    return slmondatamap.filter((s) => {
      return validCodesSet.has(s.code) || s.code.toLowerCase().includes(searchLower);
    });
  }, [slmondatamap, filteredTableData, searchTerm]);

  // --- EXPORT CSV LOGIC ---
  const handleExportCSV = () => {
    if (filteredTableData.length === 0) {
      alert("Tidak ada data untuk diekspor");
      return;
    }

    const headers = [
      "Network", "Station Code", "Summary Quality", "Quality", "Accelerometer Sensor", "Seismometer Sensor",
      "Location", "Province", "UPT", "Install Status", "Priority", "Accelerometer Status",
      "Digi/Comm", "Installation Year", "Latitude", "Longitude"
    ];

    const csvRows = filteredTableData.map(station => [
      station.jaringan || "",
      station.kode_stasiun || "",
      getStatusTextEn(station.qc_result || null),
      station.quality_percentage !== null && station.quality_percentage !== undefined ? `${station.quality_percentage.toFixed(1)}%` : "N/A",
      station.accelerometer || "",
      station.seismometer || "",
      station.lokasi || "",
      station.provinsi || "",
      station.upt_penanggung_jawab || "",
      station.status || "",
      station.prioritas || "",
      station.status_accelerometer || "",
      station.digitizer_komunikasi || "",
      station.tahun_instalasi || "",
      station.lintang || "",
      station.bujur || ""
    ]);

    const csvContent = toCsv([headers, ...csvRows]);

    downloadCsv(csvContent, `dashboard_stasiun_data_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const totalOffSlmon = slmondatamap.filter(s => getLatencyBand(s).isOff).length;
  const totalOnSlmon = slmondatamap.length - totalOffSlmon;


  return (
    <MainLayout>
      <h1 className="text-left text-2xl font-bold mt-0 mb-2 ml-1">Dashboard</h1>
      {/* --- FULL-WIDTH MAP --- */}
      <div className="w-full">
        <div className="bg-white rounded-lg shadow p-2 h-[42vh] min-h-[320px] lg:h-[400px] relative">
          <MapContainer
            center={[-2.5, 117]}
            zoom={5}
            className="w-full h-full rounded-md z-0"
            style={{ height: "100%", width: "100%" }}
          >
            <OsmTileLayer />
            {filteredMapData.map((s, idx) => (
              <Marker
                key={idx}
                position={[Number(s.geometry.coordinates[1]), Number(s.geometry.coordinates[0])]}
                icon={triangleIcon(getTriangleColor(s))}
              >
                <Popup>
                  <b>Stasiun: {s.code}</b>
                  <br />
                  Status: {getStatusTextEn(s.result)}
                  <br />
                  {s.quality_percentage !== null && `Kualitas: ${s.quality_percentage.toFixed(1)}%`}
                  <br />
                  {s.latencyStrings && s.latencyStrings.length > 0 ? (
                    <span>Latencies: {s.latencyStrings.join(", ")}</span>
                  ) : (
                    <span>Latency: No data</span>
                  )}
                </Popup>
              </Marker>
            ))}
          </MapContainer>
          <MapLegend stationData={filteredMapData} totalStationCount={filteredMapData.length} />
        </div>
      </div>

      {/* --- TOP ROW: DATE PICKER, OPERATIONAL, METADATA --- */}
            {/* --- DASHBOARD SUMMARY AND CHARTS --- */}
      <div className="grid grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)] gap-3 mt-3 items-start">
        {/* LEFT COLUMN: OPERATIONAL AND METADATA */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3 min-w-0">
          {/* OPERATIONAL */}
          <div className="bg-white rounded-xl p-3 text-center border border-gray-200 shadow min-h-[156px] flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-wide text-gray-800">
              OPERATIONAL
            </p>

            <p className="text-3xl font-bold mb-2 text-gray-900">
              {isLoading ? "..." : registeredCount}
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div className="bg-green-600 text-white rounded-md p-2">
                <p className="text-xs font-bold">ON</p>
                <p className="text-xl font-bold">
                  {isLoading ? "..." : totalOnSlmon}
                </p>
              </div>

              <div className="bg-black text-white rounded-md p-2">
                <p className="text-xs font-bold">OFF</p>
                <p className="text-xl font-bold">
                  {isLoading ? "..." : totalOffSlmon}
                </p>
              </div>
            </div>

            <p className="mt-2 text-[10px] leading-4 text-gray-500">
              Status SLMON terkini, bukan status historis tanggal pilihan.
            </p>
          </div>

          {/* METADATA */}
          <MetadataCard />
        </div>

        {/* RIGHT COLUMN: DATE PICKER AND CHARTS */}
        <div className="min-w-0">

          {/* AVAILABILITY AND QUALITY */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
            <AvailabilityCard
              availabilityPieData={availabilityPieData}
              selectedDate={selectedDate}
              isHistoricalLoading={isHistoricalLoading}
            />

            <QualityCard
              qualityPieData={qualityPieData}
              selectedDate={selectedDate}
              isHistoricalLoading={isHistoricalLoading}
            />
          </div>
        </div>
      </div>

      {/* --- DASHBOARD DATA TABLE SECTION --- */}
      <div className="bg-white p-4 rounded-xl shadow mt-3 mb-3">
        {/* HEADER: EXPORT BUTTON AND COLUMN VISIBILITY */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-3">
          {/* Export Button */}
          <div className="flex gap-2 w-full md:w-auto">
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1 px-3 py-1.5 bg-green-600 text-white text-sm font-semibold rounded hover:bg-green-700 transition-colors shadow-sm whitespace-nowrap"
              title="Export current filtered data to CSV"
            >
              <Download size={14} />
              Export
            </button>
          </div>

          {/* Column Visibility Controls */}
          <div className="flex flex-wrap gap-2 text-sm md:justify-end flex-1">
            <span className="font-medium text-gray-700 flex items-center mr-2 w-full md:w-auto">
              Show/Hide Column(s):
            </span>

            <ColumnVisibilityDropdown
              columns={getColumnVisibilityOptions(columns)}
              visibleColumns={visibleColumns}
              onToggleColumn={toggleColumnVisibility}
            />
          </div>
        </div>

        {/* DATA TABLE */}
        <div className="overflow-x-auto w-full pb-2">
          <DataTable
            columns={visibleColumnsArray}
            data={filteredTableData}
            globalFilter={searchTerm}
            setGlobalFilter={setSearchTerm}
          />
        </div>
      </div>

    </MainLayout>
  );
};

export default Dashboard;
