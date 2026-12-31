// // --- INTERFACES ---

// // --- MEMOIZED CARDS ---

// // --- DASHBOARD ---

import { useEffect, useState, useMemo, type CSSProperties } from "react";
import MainLayout from "../layouts/MainLayout";
import { MapContainer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import axiosServer from "../utilities/AxiosServer";
import dayjs from "dayjs";
import "react-datepicker/dist/react-datepicker.css";
import DataTable from "../components/DataTable";
import { ENGLISH_TABLE_LABELS } from "../components/dataTableLabels";
import type { ColumnDef } from "@tanstack/react-table";
import { Download } from "lucide-react";
import ColumnVisibilityDropdown from "../components/shared/ColumnVisibilityDropdown";
import { type Stasiun } from "../types/station";
import { type TableStasiun, type SlmonMap, type SlmonStatus, type SlmonFeatureCollection, type QCSummary, type StackedBarData } from "../components/dashboard/types";
import {
  SLMON_POLL_MS,
  SLMON_RETRY_MS,
  getSlmonFreshness,
  loadSlmonSnapshot,
  saveSlmonSnapshot,
  type SlmonFreshness,
} from "../utilities/slmonSnapshot";
import { LatencyStatus } from "../components/dashboard/LatencyStatus";
import { triangleIcon } from "../utilities/mapIcons";
import { Link } from "react-router-dom";
import {
  getTriangleColor,
  getLatencyBand,
  getPrimaryLatency,
  LATENCY_BANDS,
  NEGATIVE_LATENCY_NOTE,
  SENSOR_CHANNELS,
  SENSOR_LABELS,
  type SensorGroup,
} from "../utilities/latency";
import { getCommunication } from "../utilities/communication";
import { findAvailabilityRange, NO_DATA_RANGE } from "../utilities/availability";
import { STATUS_COLORS, textColorOn } from "../utilities/statusColors";
import { MapLegend } from "../components/dashboard/MapLegend";
import { MetadataCard } from "../components/dashboard/MetadataCard";
import { AvailabilityCard } from "../components/dashboard/AvailabilityCard";
import { getAvailabilityCategory, AVAILABILITY_CATEGORY_KEYS } from "../components/dashboard/availabilityCategory";
import { QualityCard } from "../components/dashboard/QualityCard";
import { QUALITY_CATEGORIES, QUALITY_SORT_RANK, NO_QUALITY_DATA, getQualityKey } from "../components/dashboard/qualityCategory";
import { AvailabilityBar, ColumnTitle, LiveDot, SoftBadge } from "../components/dashboard/cells";
import { ACCELEROMETER_STATUS, accelerometerStatusLabel } from "../components/dashboard/accelerometerStatus";
import { getColumnVisibilityOptions } from "../utilities/columnVisibility";
import { downloadCsv } from "../utilities/download";
import { toCsv } from "../utilities/csv";
import { OsmTileLayer } from "../components/map/OsmTileLayer";
import { DataSourceBadge } from "../components/DataSourceBadge";
import { readDataSource, isBackup, type DataSource } from "../utilities/dataSource";

const SENSOR_ORDER = Object.keys(SENSOR_CHANNELS) as SensorGroup[];

const FilterChip = ({ label, onClear }: { label: string; onClear: () => void }) => (
  <span
    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5"
    style={{ borderColor: STATUS_COLORS.grey }}
  >
    {label}
    <button type="button" onClick={onClear} aria-label={`Remove filter ${label}`} className="text-gray-500 hover:text-gray-900">
      ×
    </button>
  </span>
);

// --- DASHBOARD ---

const Dashboard = () => {
  // The latency feed (SLMON). The last good answer is kept, in memory and in this browser, so that
  // a slow or failing feed does not empty the map and the table (see utilities/slmonSnapshot.ts).
  const [savedSnapshot] = useState(() => loadSlmonSnapshot(Date.now()));
  const [slmonRaw, setSlmonRaw] = useState<SlmonStatus[]>(savedSnapshot?.features ?? []);
  const [slmonFetchedAt, setSlmonFetchedAt] = useState<number | null>(savedSnapshot?.fetchedAt ?? null);
  const [slmonFailing, setSlmonFailing] = useState(false);
  const [slmonFreshness, setSlmonFreshness] = useState<SlmonFreshness>(() =>
    getSlmonFreshness(savedSnapshot?.fetchedAt ?? null, Date.now())
  );

  const [, setCombinedData] = useState<QCSummary[]>([]);
  const [historicalQCData, setHistoricalQCData] = useState<
    Omit<QCSummary, "latencyStrings" | "primaryLatency" | "primaryColor">[]
  >([]);
  const [stationTableData, setStationTableData] = useState<Stasiun[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [registeredCount, setRegisteredCount] = useState<number>(0);
  const [, setInactiveCount] = useState<number>(0);
  // Fetched but not displayed (finding C7).
  const [, setStackedBarData] = useState<StackedBarData[]>([]);

  const [availabilityData, setAvailabilityData] = useState<Record<string, { availability: number | null }[]>>({});
  const [selectedDate] = useState<Date>(
    () => dayjs().subtract(1, "day").startOf("day").toDate()
  );

  const [isHistoricalLoading, setIsHistoricalLoading] = useState(true);
  // Fresh, cache or backup (the upstream API is off or has no data yet), with the day it describes.
  const [qualitySource, setQualitySource] = useState<DataSource | null>(null);
  const [availabilitySource, setAvailabilitySource] = useState<DataSource | null>(null);
  const [, setHistoricalError] = useState<string | null>(null);
  const [, setHistoricalDataAvailable] = useState(true);

  // Shared Search State
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Which sensor's latency the map, the legend, the ON/OFF counts and the Latency and Last Data
  // columns show. The other sensor is available as two more columns (hidden until chosen).
  const [sensorGroup, setSensorGroup] = useState<SensorGroup>("seismometer");
  const otherSensor: SensorGroup = sensorGroup === "seismometer" ? "accelerometer" : "seismometer";

  // Table filters set by clicking a pie slice or a legend row (a second click clears it).
  const [availabilityFilter, setAvailabilityFilter] = useState<string | null>(null);
  const [qualityFilter, setQualityFilter] = useState<string | null>(null);
  const [latencyFilter, setLatencyFilter] = useState<string | null>(null);
  const toggleFilter = (setter: (update: (current: string | null) => string | null) => void) =>
    (key: string) => setter((current) => (current === key ? null : key));
  const hasSelectionFilter = Boolean(availabilityFilter || qualityFilter || latencyFilter);
  const clearSelectionFilters = () => {
    setAvailabilityFilter(null);
    setQualityFilter(null);
    setLatencyFilter(null);
  };

  // Columns Visibility State (keys are the columns' accessorKey)
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    kode_stasiun: true,
    provinsi: true,
    upt_penanggung_jawab: true,
    latency_seconds: true,
    last_data: true,
    other_latency_seconds: false,
    other_last_data: false,
    availability_percentage: true,
    quality_percentage: true,
    prioritas: true,
    communication: true,
    seismometer: false,
    accelerometer_status: true,
    lokasi: false,
    digitizer_komunikasi: false,
    lintang: false,
    bujur: false,
  });

  const toggleColumnVisibility = (columnKey: string) => {
    setVisibleColumns(prev => ({
      ...prev,
      [columnKey]: !prev[columnKey]
    }));
  };

  // Data Availability and Data Quality describe the day before, not now.
  const dataDateLabel = dayjs(selectedDate).format("DD MMM YYYY");

  const noQuality = QUALITY_CATEGORIES[QUALITY_CATEGORIES.length - 1]; // the grey "No Data" look

  // The whole cell in the colour of the station's latency band: black text, white on the dark
  // colours (see textColorOn). Data 5 to 30 minutes old is dimmed, and nothing is coloured until
  // data has arrived.
  const bandCellStyle = (latencyKey: string | null | undefined): CSSProperties | undefined => {
    if (slmonFreshness === "loading") return undefined;
    const band = LATENCY_BANDS.find((b) => b.key === latencyKey);
    const color = band?.color ?? STATUS_COLORS.grey;
    return {
      backgroundColor: color,
      color: textColorOn(color),
      fontWeight: 600,
      opacity: slmonFreshness === "stale" ? 0.5 : 1,
    };
  };

  // The Latency and Last Data columns of one sensor. `read` picks the sensor's values from a row.
  const latencyColumns = (
    secondsKey: "latency_seconds" | "other_latency_seconds",
    lastDataKey: "last_data" | "other_last_data",
    sensor: SensorGroup,
    read: (row: TableStasiun) => {
      key: string | null | undefined;
      text: string | undefined;
      seconds: number | null | undefined;
      lastData: string | null | undefined;
    }
  ): ColumnDef<TableStasiun>[] => {
    const name = SENSOR_LABELS[sensor];
    const live = (
      <>
        <LiveDot />
        Live · {name}
      </>
    );
    return [
      {
        header: () => <ColumnTitle title={secondsKey === "latency_seconds" ? "Latency" : `${name} Latency`} subtitle={live} />,
        meta: {
          label: secondsKey === "latency_seconds" ? "Latency" : `${name} Latency`,
          cellStyle: (row: TableStasiun) => bandCellStyle(read(row).key),
        },
        accessorKey: secondsKey,
        // OFF and stations missing from the feed sort after every real latency
        accessorFn: (row) => read(row).seconds ?? Number.MAX_SAFE_INTEGER,
        enableSorting: true,
        sortDescFirst: true, // first click: worst first (OFF, then the highest latency)
        cell: ({ row }) => {
          // Nothing has arrived yet: say so, instead of claiming there is no data.
          if (slmonFreshness === "loading") return <span className="text-xs text-gray-400">Loading…</span>;
          const { key, text } = read(row.original);
          const band = LATENCY_BANDS.find((b) => b.key === key);
          if (!band) return NO_DATA_RANGE.shortLabel;
          return (
            <span title={band.warning ? NEGATIVE_LATENCY_NOTE : `${name} latency ${band.key}`}>
              {band.warning ? `⚠ ${text}` : text ?? band.key}
            </span>
          );
        },
      },
      {
        header: () => (
          <ColumnTitle title={lastDataKey === "last_data" ? "Last Data (UTC)" : `${name} Last Data (UTC)`} subtitle={live} />
        ),
        meta: {
          label: lastDataKey === "last_data" ? "Last Data (UTC)" : `${name} Last Data (UTC)`,
          cellStyle: (row: TableStasiun) => bandCellStyle(read(row).key),
        },
        accessorKey: lastDataKey,
        // ISO text sorts in time order; unknown sorts as the oldest
        accessorFn: (row) => read(row).lastData ?? "",
        enableSorting: true,
        sortDescFirst: false, // first click: oldest first
        cell: ({ row }) => {
          if (slmonFreshness === "loading") return <span className="text-xs text-gray-400">Loading…</span>;
          const { key, lastData } = read(row.original);
          if (!key) return NO_DATA_RANGE.shortLabel;
          return <span className="whitespace-nowrap">{lastData ?? "-"}</span>;
        },
      },
    ];
  };

  // The columns that need numbers to sort by (latency, availability, quality) keep a real row
  // property as accessorKey, so the column picker can list them, and sort through accessorFn.
  const columns: ColumnDef<TableStasiun>[] = [
    {
      header: "Station Code",
      accessorKey: "kode_stasiun",
      enableSorting: true,
      cell: (info) => (
        <Link
          to={`/station-daily/${info.row.original.kode_stasiun}`}
          className="text-blue-600 hover:underline font-medium"
        >
          {info.row.original.kode_stasiun}
        </Link>
      ),
    },
    { header: "Province", accessorKey: "provinsi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "UPT", accessorKey: "upt_penanggung_jawab", enableSorting: true, cell: (info) => info.getValue() },
    // Latency and Last Data are live (SLMON, refreshed every 30 s) and colour the whole cell in the
    // colour of the station's latency band. The two data columns are for the previous day.
    // The first pair follows the selected sensor; the second pair (hidden until chosen) is the other one.
    ...latencyColumns("latency_seconds", "last_data", sensorGroup, (row) => ({
      key: row.latency_key,
      text: row.latency_text,
      seconds: row.latency_seconds,
      lastData: row.last_data,
    })),
    ...latencyColumns("other_latency_seconds", "other_last_data", otherSensor, (row) => ({
      key: row.other_latency_key,
      text: row.other_latency_text,
      seconds: row.other_latency_seconds,
      lastData: row.other_last_data,
    })),
    {
      header: () => <ColumnTitle title="Data Availability" subtitle={dataDateLabel} />,
      meta: { label: "Data Availability" },
      accessorKey: "availability_percentage",
      accessorFn: (row) => row.availability_percentage ?? -1,
      enableSorting: true,
      sortDescFirst: false, // first click: worst first (no data, then the lowest value)
      cell: ({ row }) => {
        const value = row.original.availability_percentage;
        if (value === null || value === undefined) {
          return <SoftBadge background={noQuality.soft} color={noQuality.softText} label={NO_DATA_RANGE.shortLabel} />;
        }
        const range = findAvailabilityRange(value);
        return <AvailabilityBar value={value} color={range.chartColor} title={range.label} />;
      },
    },
    {
      header: () => <ColumnTitle title="Data Quality" subtitle={dataDateLabel} />,
      meta: { label: "Data Quality" },
      accessorKey: "quality_percentage",
      // Sorted by category (No Data, Poor, Fair, Good), and by the percentage inside a category
      accessorFn: (row) =>
        (QUALITY_SORT_RANK[row.quality_key ?? NO_QUALITY_DATA] ?? 0) * 1000 + (row.quality_percentage ?? 0),
      enableSorting: true,
      sortDescFirst: false, // first click: worst first
      cell: ({ row }) => {
        const category = QUALITY_CATEGORIES.find((c) => c.key === row.original.quality_key) ?? noQuality;
        return <SoftBadge background={category.soft} color={category.softText} label={category.key} />;
      },
    },
    { header: "Priority", accessorKey: "prioritas", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Communication", accessorKey: "communication", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Seismometer (Sensor)", accessorKey: "seismometer", enableSorting: true, cell: (info) => info.getValue() || "-" },
    {
      header: "Accelerometer Status",
      accessorKey: "accelerometer_status",
      enableSorting: true,
      cell: ({ row }) => {
        const status = ACCELEROMETER_STATUS[row.original.accelerometer_status ?? "inactive"];
        return (
          <SoftBadge
            background={status.soft}
            color={status.softText}
            label={status.label}
            title="Active while an in-use channel in the station history measures acceleration (M/S**2)"
          />
        );
      },
    },
    { header: "Location", accessorKey: "lokasi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Digitizer", accessorKey: "digitizer_komunikasi", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Latitude", accessorKey: "lintang", enableSorting: true, cell: (info) => info.getValue() },
    { header: "Longitude", accessorKey: "bujur", enableSorting: true, cell: (info) => info.getValue() },
  ];

  const visibleColumnsArray = columns.filter(column => {
    const key = "accessorKey" in column ? column.accessorKey : undefined;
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
      setQualitySource(readDataSource(qcResponse.headers));
      setAvailabilitySource(
        availabilityResponse.data?.data_source ?? readDataSource(availabilityResponse.headers)
      );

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
          `No Data Quality or Data Availability for ${date}.`
        );
      }
    } catch (error) {
      console.error(
        `Failed to load the data for ${date}:`,
        error
      );

      setHistoricalQCData([]);
      setQualitySource(null);
      setAvailabilitySource(null);
      setCombinedData([]);
      setAvailabilityData({});
      setHistoricalDataAvailable(false);
      setHistoricalError(
        `Failed to load the data for ${date}. Check the connection or try again.`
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

        const stations = Array.isArray(response.data) ? response.data : [];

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

  // Fetches the latency feed every 30 s, or again after 10 s when it failed. A failure never
  // clears what is shown: the last good data stays, and the status above the map says how old it is.
  useEffect(() => {
    let isMounted = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fetchSlmonData = async () => {
      let succeeded = false;
      try {
        const response = await axiosServer.get<SlmonFeatureCollection>(
          "/api/dashboard/slmon/laststatus"
        );
        if (!isMounted) return;

        const features = Array.isArray(response.data?.features) ? response.data.features : [];
        if (features.length > 0) {
          // The server says how old its copy is (it may be an old one, served because SLMON failed).
          const fetchedAt = Date.now() - (response.data.age_seconds ?? 0) * 1000;
          setSlmonRaw(features);
          setSlmonFetchedAt(fetchedAt);
          setSlmonFreshness(getSlmonFreshness(fetchedAt, Date.now()));
          saveSlmonSnapshot({ fetchedAt, features });
          succeeded = response.data.stale !== true;
        }
      } catch (error) {
        console.error("Failed to fetch the SLMON status:", error);
      } finally {
        if (isMounted) {
          setSlmonFailing(!succeeded);
          setIsLoading(false);
          timer = setTimeout(() => void fetchSlmonData(), succeeded ? SLMON_POLL_MS : SLMON_RETRY_MS);
        }
      }
    };

    void fetchSlmonData();

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  // Data gets older while nothing new arrives: re-check how old it is.
  useEffect(() => {
    const check = () => setSlmonFreshness(getSlmonFreshness(slmonFetchedAt, Date.now()));
    const id = setInterval(check, 15_000);
    return () => clearInterval(id);
  }, [slmonFetchedAt]);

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
        console.error('Failed to fetch the latency history:', error);
      }
    };

    fetchStackedBarData();
  }, []);

  const historicalQCDict = useMemo(() => {
    return new Map(
      historicalQCData.map((station) => [station.code, station])
    );
  }, [historicalQCData]);

  // The feed stations with the QC result of the selected day added (for the map popup and legend).
  const slmondatamap = useMemo<SlmonMap[]>(
    () =>
      slmonRaw.map((station) => {
        const code = station.properties.sta;
        const qc = historicalQCDict.get(code);

        const latencyStrings = [
          station.properties.latency1 || "N/A",
          station.properties.latency2 || "N/A",
          station.properties.latency3 || "N/A",
          station.properties.latency4 || "N/A",
          station.properties.latency5 || "N/A",
          station.properties.latency6 || "N/A",
        ];

        const lastDataStrings = [
          station.properties.timech1,
          station.properties.timech2,
          station.properties.timech3,
          station.properties.timech4,
          station.properties.timech5,
          station.properties.timech6,
        ].map((time) => time ?? "");

        const channelNames = [
          station.properties.ch1,
          station.properties.ch2,
          station.properties.ch3,
          station.properties.ch4,
          station.properties.ch5,
          station.properties.ch6,
        ].map((name) => name ?? "");

        return {
          ...station,
          code,
          latencyStrings,
          lastDataStrings,
          channelNames,
          quality_percentage: qc?.quality_percentage ?? null,
          result: qc?.result ?? null,
          site_quality: qc?.site_quality ?? null,
        };
      }),
    [slmonRaw, historicalQCDict]
  );

  const slmonByCode = useMemo(
    () => new Map(slmondatamap.map((station) => [station.code, station])),
    [slmondatamap]
  );

  // The dashboard covers the operational (aktif) stations only, the same set the SLMON feed has.
  const activeStations = useMemo(
    () => stationTableData.filter((station) => station.status === "aktif"),
    [stationTableData]
  );

  const augmentedTableData = useMemo<TableStasiun[]>(() => {
    return activeStations.map((station) => {
      const code = station.kode_stasiun;
      const qcData = historicalQCDict.get(code);

      const records = availabilityData[code];
      const rawAvailability =
        Array.isArray(records) && records.length > 0 ? records[0]?.availability : undefined;
      const availability = typeof rawAvailability === "number" ? rawAvailability : null;

      // Latency older than 30 minutes is unknown, not a value to show.
      const slmon = slmonFreshness === "unknown" ? undefined : slmonByCode.get(code);
      const latency = slmon ? getPrimaryLatency(slmon, sensorGroup) : null;
      const other = slmon ? getPrimaryLatency(slmon, otherSensor) : null;

      return {
        ...station,
        qc_result: qcData?.result ?? null,
        quality_percentage: qcData?.quality_percentage ?? null,
        quality_key: getQualityKey(qcData?.result),
        availability_percentage: availability,
        availability_key: getAvailabilityCategory(availability),
        latency_seconds: latency?.seconds ?? null,
        latency_text: latency?.text ?? "-",
        latency_key: latency?.band.key ?? null,
        last_data: latency?.lastData ?? null,
        other_latency_seconds: other?.seconds ?? null,
        other_latency_text: other?.text ?? "-",
        other_latency_key: other?.band.key ?? null,
        other_last_data: other?.lastData ?? null,
        communication: getCommunication(station.digitizer_komunikasi),
      };
    });
  }, [activeStations, historicalQCDict, availabilityData, slmonByCode, slmonFreshness, sensorGroup, otherSensor]);

  const filteredTableData = useMemo(() => {
    if (!searchTerm) return augmentedTableData;
    const searchLower = searchTerm.toLowerCase();

    return augmentedTableData.filter((station) => {
      const qcStatusText = (station.quality_key ?? NO_QUALITY_DATA).toLowerCase();

      return (
        station.kode_stasiun?.toLowerCase().includes(searchLower) ||
        station.lokasi?.toLowerCase().includes(searchLower) ||
        station.provinsi?.toLowerCase().includes(searchLower) ||
        station.upt_penanggung_jawab?.toLowerCase().includes(searchLower) ||
        station.jaringan?.toLowerCase().includes(searchLower) ||
        station.prioritas?.toLowerCase().includes(searchLower) ||
        station.seismometer?.toLowerCase().includes(searchLower) ||
        station.communication?.toLowerCase().includes(searchLower) ||
        qcStatusText.includes(searchLower)
      );
    });
  }, [augmentedTableData, searchTerm]);

  // The charts count the stations matching the search; clicking one of them narrows only the table.
  const qualityPieData = useMemo(() => {
    const counts: Record<string, number> = Object.fromEntries(
      QUALITY_CATEGORIES.map((category) => [category.key, 0])
    );
    filteredTableData.forEach((station) => {
      counts[station.quality_key ?? NO_QUALITY_DATA] += 1;
    });
    return QUALITY_CATEGORIES.map((category) => ({ name: category.key, value: counts[category.key] }));
  }, [filteredTableData]);

  const availabilityPieData = useMemo(() => {
    // Same bands as the availability pages, plus "No Data" (utilities/availability.ts).
    const categories: Record<string, number> = Object.fromEntries(
      AVAILABILITY_CATEGORY_KEYS.map((key) => [key, 0])
    );
    filteredTableData.forEach((station) => {
      categories[station.availability_key ?? NO_DATA_RANGE.key] += 1;
    });
    return Object.entries(categories)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [filteredTableData]);

  // What the table shows: the search result narrowed by the clicked slices / legend rows.
  const tableData = useMemo(
    () =>
      filteredTableData.filter(
        (station) =>
          (!availabilityFilter || station.availability_key === availabilityFilter) &&
          (!qualityFilter || station.quality_key === qualityFilter) &&
          (!latencyFilter || station.latency_key === latencyFilter)
      ),
    [filteredTableData, availabilityFilter, qualityFilter, latencyFilter]
  );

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
    if (tableData.length === 0) {
      alert("No data to export");
      return;
    }

    // The rows currently listed (search and clicked filters applied), with every column.
    const dataDate = dayjs(selectedDate).format("YYYY-MM-DD");
    const headers = [
      "Station Code", "Province", "UPT",
      "Seismometer Latency (live)", "Seismometer Last Data (UTC)", "Accelerometer Latency (live)", "Accelerometer Last Data (UTC)",
      `Data Availability (${dataDate})`,
      `Data Quality (${dataDate})`,
      "Priority", "Communication", "Seismometer Sensor", "Accelerometer Status", "Location",
      "Digitizer", "Latitude", "Longitude"
    ];

    const csvRows = tableData.map(station => [
      station.kode_stasiun || "",
      station.provinsi || "",
      station.upt_penanggung_jawab || "",
      ...(["seismometer", "accelerometer"] as SensorGroup[]).flatMap((group) => {
        // The row holds the selected sensor and the other one
        const selected = group === sensorGroup;
        const key = selected ? station.latency_key : station.other_latency_key;
        const text = selected ? station.latency_text : station.other_latency_text;
        const lastData = selected ? station.last_data : station.other_last_data;
        return [key ? text ?? "" : "No Data", key ? lastData ?? "" : "No Data"];
      }),
      station.availability_percentage !== null && station.availability_percentage !== undefined ? `${station.availability_percentage.toFixed(1)}%` : "No Data",
      station.quality_key ?? NO_QUALITY_DATA,
      station.prioritas || "",
      station.communication || "",
      station.seismometer || "",
      accelerometerStatusLabel(station.accelerometer_status),
      station.lokasi || "",
      station.digitizer_komunikasi || "",
      station.lintang || "",
      station.bujur || ""
    ]);

    const csvContent = toCsv([headers, ...csvRows]);

    downloadCsv(csvContent, `dashboard_stasiun_data_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const totalOffSlmon = slmondatamap.filter(s => getLatencyBand(s, sensorGroup).isOff).length;
  const totalOnSlmon = slmondatamap.length - totalOffSlmon;
  // Nothing yet shows "...", data older than 30 minutes shows "–" (unknown), never a wrong number.
  const slmonCount = (count: number) =>
    slmonFreshness === "loading" ? "..." : slmonFreshness === "unknown" ? "–" : count;


  return (
    <MainLayout>
      <div className="mb-2 ml-1 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-left text-2xl font-bold">Dashboard</h1>
        {/* Which sensor's latency the map, the legend, ON/OFF and the Latency columns show */}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-gray-600">Latency of</span>
          <div role="group" aria-label="Sensor of the latency" className="inline-flex overflow-hidden rounded-md border border-gray-300">
            {SENSOR_ORDER.map((group) => (
              <button
                type="button"
                key={group}
                aria-pressed={sensorGroup === group}
                onClick={() => setSensorGroup(group)}
                className={`px-3 py-1 font-medium ${
                  sensorGroup === group ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-50"
                }`}
              >
                {SENSOR_LABELS[group]}
              </button>
            ))}
          </div>
        </div>
      </div>
      {/* --- FULL-WIDTH MAP --- */}
      <div className="w-full">
        <div className="bg-white rounded-lg shadow p-2 h-[55vh] min-h-[420px] lg:h-[min(62vh,640px)] relative">
          <MapContainer
            center={[-2.5, 117]}
            zoom={5}
            // Smaller zoom steps: the + and - buttons change the zoom by half a level, the view can rest
            // on quarter levels, and the mouse wheel needs twice the scrolling per level.
            zoomDelta={0.5}
            zoomSnap={0.25}
            wheelPxPerZoomLevel={120}
            className="w-full h-full rounded-md z-0"
            style={{ height: "100%", width: "100%" }}
          >
            <OsmTileLayer />
            {filteredMapData.map((s, idx) => (
              <Marker
                key={idx}
                position={[Number(s.geometry.coordinates[1]), Number(s.geometry.coordinates[0])]}
                icon={triangleIcon(slmonFreshness === "unknown" ? STATUS_COLORS.grey : getTriangleColor(s, sensorGroup))}
                opacity={slmonFreshness === "stale" ? 0.5 : 1}
              >
                <Popup>
                  {/* The map is about latency: every channel of both sensors, the shown sensor in bold. */}
                  <b>Station: {s.code}</b>
                  {SENSOR_ORDER.map((group) => (
                    <div key={group} style={{ fontWeight: group === sensorGroup ? 700 : 400 }}>
                      {SENSOR_LABELS[group]}:{" "}
                      {SENSOR_CHANNELS[group]
                        .map((i) => `${s.channelNames?.[i] || `ch${i + 1}`} ${s.latencyStrings[i] ?? "N/A"}`)
                        .join(" · ")}
                    </div>
                  ))}
                  {getLatencyBand(s, sensorGroup).warning && (
                    <div>⚠ {NEGATIVE_LATENCY_NOTE}</div>
                  )}
                </Popup>
              </Marker>
            ))}
          </MapContainer>
          <LatencyStatus freshness={slmonFreshness} failing={slmonFailing} fetchedAt={slmonFetchedAt} />
          <MapLegend
            stationData={filteredMapData}
            sensor={sensorGroup}
            dimmed={slmonFreshness !== "fresh"}
            totalStationCount={filteredMapData.length}
            selected={latencyFilter}
            onSelect={toggleFilter(setLatencyFilter)}
          />
        </div>
      </div>

      {/* --- TOP ROW: DATE PICKER, OPERATIONAL, METADATA --- */}
            {/* --- DASHBOARD SUMMARY AND CHARTS --- */}
      {/* The left column (Operational, Metadata) takes about a quarter of the width, between 300 and
          440 px, so that the two charts do not get more room than they need. */}
      <div className="grid grid-cols-1 xl:grid-cols-[clamp(300px,28%,440px)_minmax(0,1fr)] gap-3 mt-3 items-start">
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
                  {slmonCount(totalOnSlmon)}
                </p>
              </div>

              <div className="bg-black text-white rounded-md p-2">
                <p className="text-xs font-bold">OFF</p>
                <p className="text-xl font-bold">
                  {slmonCount(totalOffSlmon)}
                </p>
              </div>
            </div>

            <p className="mt-2 text-[10px] leading-4 text-gray-500">
              {SENSOR_LABELS[sensorGroup]} · current SLMON status, not the status of a past date.
            </p>
          </div>

          {/* METADATA */}
          <MetadataCard />
        </div>

        {/* RIGHT COLUMN: DATE PICKER AND CHARTS */}
        <div className="min-w-0">

          {/* AVAILABILITY AND QUALITY */}
          {!isHistoricalLoading && (isBackup(availabilitySource) || isBackup(qualitySource)) && (
            <div className="mb-3 space-y-1">
              {isBackup(availabilitySource) && (
                <DataSourceBadge source={availabilitySource} detail />
              )}
              {isBackup(qualitySource) &&
                // One note when both are the same copy of the same day
                !(isBackup(availabilitySource) &&
                  availabilitySource.dataDate === qualitySource.dataDate &&
                  availabilitySource.reason === qualitySource.reason) && (
                  <DataSourceBadge source={qualitySource} detail />
                )}
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
            <AvailabilityCard
              availabilityPieData={availabilityPieData}
              selectedDate={selectedDate}
              dataSource={availabilitySource}
              isHistoricalLoading={isHistoricalLoading}
              selected={availabilityFilter}
              onSelect={toggleFilter(setAvailabilityFilter)}
            />

            <QualityCard
              qualityPieData={qualityPieData}
              selectedDate={selectedDate}
              dataSource={qualitySource}
              isHistoricalLoading={isHistoricalLoading}
              selected={qualityFilter}
              onSelect={toggleFilter(setQualityFilter)}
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

        {/* ACTIVE FILTERS (set by clicking the charts or legends above) */}
        {hasSelectionFilter && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-gray-600">Filtered by:</span>
            {availabilityFilter && (
              <FilterChip
                label={`Data Availability ${availabilityFilter}`}
                onClear={() => setAvailabilityFilter(null)}
              />
            )}
            {qualityFilter && (
              <FilterChip label={`Data Quality ${qualityFilter}`} onClear={() => setQualityFilter(null)} />
            )}
            {latencyFilter && (
              <FilterChip label={`Latency ${latencyFilter}`} onClear={() => setLatencyFilter(null)} />
            )}
            <button
              type="button"
              onClick={clearSelectionFilters}
              className="text-blue-600 hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {/* DATA TABLE */}
        <div className="overflow-x-auto w-full pb-2">
          <DataTable
            columns={visibleColumnsArray}
            data={tableData}
            globalFilter={searchTerm}
            setGlobalFilter={setSearchTerm}
            manualGlobalFilter
            // Keep the page when the latency is refreshed (every 30 s)
            pageResetKey={JSON.stringify([searchTerm, availabilityFilter, qualityFilter, latencyFilter, sensorGroup])}
            initialSorting={[{ id: "kode_stasiun", desc: false }]}
            totalCount={activeStations.length}
            itemName="stations"
            pageSizeOptions={[25, 50, 100]}
            initialPageSize={25}
            allowShowAll
            searchPlaceholder="Search"
            labels={ENGLISH_TABLE_LABELS}
          />
        </div>
      </div>

    </MainLayout>
  );
};

export default Dashboard;
