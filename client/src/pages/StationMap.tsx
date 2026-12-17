import { selectedOptions, type FilterValues } from "../utilities/filterValues";
import { useState, useEffect, useMemo } from "react";
import MainLayout from "../layouts/MainLayout";
import axiosServer from "../utilities/AxiosServer";
import { MapContainer, Marker } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import marker2x from "leaflet/dist/images/marker-icon-2x.png";
import marker from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import DataTable from "../components/DataTable";
import TableFilters from "../components/TableFilters";
import FieldGuidelines from "../components/FieldGuidelines";
import { Link } from "react-router-dom";
import { Download, Upload, FileText } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import ColumnVisibilityDropdown from "../components/shared/ColumnVisibilityDropdown";
import { type Stasiun } from "../types/station";
import { getColumnVisibilityOptions } from "../utilities/columnVisibility";
import { getMarkerIcon } from "../components/station-map/markers";
import { MapClickHandler } from "../components/station-map/MapClickHandler";
import { MapResizeHandler } from "../components/map/MapResizeHandler";
import { downloadCsv } from "../utilities/download";
import { toCsv } from "../utilities/csv";
import { OsmTileLayer } from "../components/map/OsmTileLayer";
import { usePermission } from "../hooks/usePermission";

// Fix Leaflet default markers
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl: marker2x,
  iconUrl: marker,
  shadowUrl: markerShadow,
});

const StationMap = () => {
  const [data, setData] = useState<Stasiun[]>([]);
  const [loading, setLoading] = useState(true);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const canImport = usePermission("station:import");
  const [showForeignKeyHelp, setShowForeignKeyHelp] = useState(false);
  const [foreignKeyOptions, setForeignKeyOptions] = useState<{
    provinces: string[];
    upts: string[];
    networks: string[];
  } | null>(null);

  // Filter states: Default to 'aktif' stations on initial load
  const [filters, setFilters] = useState<FilterValues>({
    provinsi: [],
    upt: [],
    tahun_instalasi: [],
    prioritas: [],
    status: ["aktif"],
    status_accelerometer: []
  });

  // Search station identity only
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Upgraded: Added new columns to visibility state mapping
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    net: true,
    jaringan: true,
    kode_stasiun: true,
    accelerometer: true,        // Active Sensor Name
    seismometer: true,          // Active Sensor Name
    lokasi: true,
    provinsi: true,
    upt_penanggung_jawab: true,
    status: true,
    prioritas: true,
    status_accelerometer: false, // Installation Status string
    digitizer_komunikasi: true,
    tahun_instalasi: true,
    lintang: true,
    bujur: true,
  });

  // Selected station for card display
  const [selectedStation, setSelectedStation] = useState<Stasiun | null>(null);
  const [filterOpen, setFilterOpen] = useState(true);
  // Column visibility toggle handler
  const toggleColumnVisibility = (columnKey: string) => {
    setVisibleColumns(prev => ({
      ...prev,
      [columnKey]: !prev[columnKey]
    }));
  };

  const handleDownloadTemplate = () => {
    const headers = [
      "net", "kode_stasiun", "lintang", "bujur", "elevasi", "lokasi",
      "provinsi", "upt_penanggung_jawab", "status", "tahun_instalasi",
      "jaringan", "prioritas", "keterangan", "accelerometer",
      "digitizer_komunikasi", "tipe_shelter", "lokasi_shelter",
      "penjaga_shelter", "kondisi_shelter", "assets_shelter",
      "access_shelter", "photo_shelter", "penggantian_terakhir_alat", "is_sample"
    ];

    const sampleData = [
      "IA", "ABC123", "-6.2088", "106.8456", "100", "Jakarta Pusat",
      "DKI Jakarta", "UPT Jakarta", "aktif", "2020", "BMKG", "P1",
      "Sample station description", "installed", "installed", "bunker",
      "outside_BMKG_office", "ada", "baik", "GPS, Solar Panel, Battery",
      "Easy access, 24/7 available", "shelter_photo.jpg", "2023-01-15", "true"
    ];

    const csvContent = toCsv([headers, sampleData]);

    downloadCsv(csvContent, `station_template_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const fetchForeignKeyOptions = async () => {
    try {
      const response = await axiosServer.get('/api/stasiun/foreign-key-options');
      setForeignKeyOptions(response.data.data);
      setShowForeignKeyHelp(true);
    } catch (error) {
      console.error('Error fetching foreign key options:', error);
      alert('Failed to fetch foreign key options');
    }
  };

  const handleImportCSV = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImportLoading(true);
    setImportError(null);
    setImportSuccess(null);

    try {
      const formData = new FormData();
      formData.append('csvFile', file);

      const response = await axiosServer.post('/api/stasiun/import-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (response.data.success) {
        setImportSuccess(`Successfully imported ${response.data.insertedCount} stations`);
        const stationsResponse = await axiosServer.get("/api/stasiun/public/sensor"); // ROUTE UPDATED
        setData(stationsResponse.data);
      } else {
        setImportError(response.data.message || 'Import failed');
      }
    } catch (error) {
      console.error('Import error:', error);
      setImportError('Failed to import CSV file');
    } finally {
      setImportLoading(false);
      event.target.value = '';
    }
  };

  const handleExportCSV = () => {
    if (filteredData.length === 0) {
      alert("Tidak ada data untuk diekspor");
      return;
    }

    const headers = [
      "Net", "Jaringan", "Kode Stasiun", "Accelerometer (Sensor)", "Seismometer (Sensor)",
      "Lokasi", "Provinsi", "UPT", "Status", "Tahun Instalasi", "Lintang", "Bujur",
      "Elevasi", "Prioritas", "Keterangan", "Status Accelerometer", "Digitizer Komunikasi",
      "Tipe Shelter", "Lokasi Shelter", "Penjaga Shelter", "Kondisi Shelter",
      "Assets Shelter", "Access Shelter", "Photo Shelter",
      "Penggantian Terakhir Alat", "Updated At"
    ];

    const csvRows = filteredData.map(station => [
      station.net, station.jaringan, station.kode_stasiun, station.accelerometer || "-", station.seismometer || "-",
      station.lokasi, station.provinsi, station.upt_penanggung_jawab, station.status, station.tahun_instalasi,
      station.lintang, station.bujur, station.elevasi, station.prioritas, station.keterangan || "",
      station.status_accelerometer, station.digitizer_komunikasi, station.tipe_shelter || "",
      station.lokasi_shelter, station.penjaga_shelter, station.kondisi_shelter || "",
      station.assets_shelter || "", station.access_shelter || "",
      station.photo_shelter || "", station.penggantian_terakhir_alat || "",
      station.updated_at
    ]);

    const csvContent = toCsv([headers, ...csvRows]);

    downloadCsv(csvContent, `stasiun_data_${new Date().toISOString().split('T')[0]}.csv`);
  };

  useEffect(() => {
    axiosServer
      .get("/api/stasiun/public/sensor") // ROUTE UPDATED HERE
      .then((res) => {
        setData(res.data);
      })
      .catch((err) => {
        console.error("Error fetching station data:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  // Unified search: station identity only.
  // Advanced filters remain responsible for station attributes.
  const filteredData = data && Array.isArray(data) ? data.filter((station) => {
    const searchLower = searchTerm.toLowerCase();

    const matchesSearch =
      searchTerm === "" ||
      station.kode_stasiun?.toLowerCase().includes(searchLower) ||
      station.lokasi?.toLowerCase().includes(searchLower);

    return (
      matchesSearch &&
      (selectedOptions(filters.prioritas).length === 0 || selectedOptions(filters.prioritas).includes(station.prioritas)) &&
      (selectedOptions(filters.provinsi).length === 0 || selectedOptions(filters.provinsi).includes(station.provinsi)) &&
      (selectedOptions(filters.upt).length === 0 || selectedOptions(filters.upt).includes(station.upt_penanggung_jawab)) &&
      (selectedOptions(filters.tahun_instalasi).length === 0 || selectedOptions(filters.tahun_instalasi).includes(String(station.tahun_instalasi))) &&
      (selectedOptions(filters.status).length === 0 || selectedOptions(filters.status).includes(station.status)) &&
      (selectedOptions(filters.status_accelerometer).length === 0 || selectedOptions(filters.status_accelerometer).includes(station.status_accelerometer))
    );
  }) : [];

  const allOptions = useMemo(() => {
    if (!data || !Array.isArray(data)) return { provinsi: [], upt: [], tahun: [], prioritas: [], status: [], status_accelerometer: [] };

    return {
      provinsi: Array.from(new Set(data.map(s => s.provinsi))).filter(v => v !== null && v !== undefined).sort(),
      upt: Array.from(new Set(data.map(s => s.upt_penanggung_jawab))).filter(v => v !== null && v !== undefined).sort(),
      tahun: Array.from(new Set(data.map(s => s.tahun_instalasi))).filter(v => v !== null && v !== undefined).sort(),
      prioritas: Array.from(new Set(data.map(s => s.prioritas))).filter(v => v !== null && v !== undefined).sort(),
      status: Array.from(new Set(data.map(s => s.status))).filter(v => v !== null && v !== undefined).sort(),
      status_accelerometer: ["installed", "not_installed"]
    };
  }, [data]);

  const filterConfig = useMemo(() => ({
    provinsi: { label: "Provinsi", type: "multi" as const, options: allOptions.provinsi },
    upt: { label: "UPT", type: "multi" as const, options: allOptions.upt },
    tahun_instalasi: { label: "Tahun Instalasi", type: "multi" as const, options: allOptions.tahun.map(String) },
    prioritas: { label: "Prioritas", type: "multi" as const, options: allOptions.prioritas },
    status: { label: "Status", type: "multi" as const, options: allOptions.status },
    status_accelerometer: { label: "Status Akselerometer", type: "multi" as const, options: allOptions.status_accelerometer }
  }), [allOptions]);

  const center: [number, number] = [-2.5, 118];

  // Upgraded: Modified array layout structure to support clean dynamic sorting
  const columns: ColumnDef<Stasiun>[] = [
    {
      header: "Net",
      accessorKey: "net",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Network",
      accessorKey: "jaringan",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Station Code",
      accessorKey: "kode_stasiun",
      enableSorting: true,
      // Opens the detail page, like the Detail button of the map card
      cell: (info) => (
        <Link
          to={`/station-map/${info.row.original.kode_stasiun}`}
          state={{ station: info.row.original }}
          className="text-blue-600 hover:underline font-medium"
        >
          {info.getValue<string>()}
        </Link>
      ),
    },
    {
      header: "Accelerometer (Sensor)",
      accessorKey: "accelerometer",
      enableSorting: true,
      cell: (info) => info.getValue() || "-",
    },
    {
      header: "Seismometer (Sensor)",
      accessorKey: "seismometer",
      enableSorting: true,
      cell: (info) => info.getValue() || "-",
    },
    {
      header: "Location",
      accessorKey: "lokasi",
      enableSorting: true,
      cell: (info) => (
        <Link
          to={`/station-map/${info.row.original.kode_stasiun}`}
          state={{ station: info.row.original }}
          className="text-blue-600 hover:underline font-medium text-left"
        >
          {info.getValue<string>()}
        </Link>
      ),
    },
    {
      header: "Province",
      accessorKey: "provinsi",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "UPT",
      accessorKey: "upt_penanggung_jawab",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Status",
      accessorKey: "status",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Priority",
      accessorKey: "prioritas",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Accel Status",
      accessorKey: "status_accelerometer",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Digi/Comm",
      accessorKey: "digitizer_komunikasi",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Installation Year",
      accessorKey: "tahun_instalasi",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Latitude",
      accessorKey: "lintang",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
    {
      header: "Longitude",
      accessorKey: "bujur",
      enableSorting: true,
      cell: (info) => info.getValue(),
    },
  ];

  const visibleColumnsArray = columns.filter(column => {
    const key = "accessorKey" in column ? column.accessorKey : undefined;
    return key ? visibleColumns[key] : true;
  });

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <MainLayout>
        <h1 className="text-left text-2xl font-bold mt-0 mb-2 ml-1">
          Station Metadata
        </h1>

        {/* Foreign Key Options Modal */}
        {showForeignKeyHelp && foreignKeyOptions && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[80vh] overflow-y-auto">
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold text-gray-800">Valid Foreign Key Options</h3>
                  <button
                    onClick={() => setShowForeignKeyHelp(false)}
                    className="text-gray-500 hover:text-gray-700 text-2xl"
                  >
                    ×
                  </button>
                </div>

                <div className="grid md:grid-cols-3 gap-6">
                  {/* Provinces */}
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-2 flex items-center gap-2">
                      📍 Provinces (provinsi)
                    </h4>
                    <div className="bg-gray-50 p-3 rounded-lg max-h-48 overflow-y-auto">
                      <ul className="text-sm space-y-1">
                        {foreignKeyOptions.provinces.map((province, index) => (
                          <li key={index} className="text-gray-600 hover:text-gray-800 cursor-default">
                            "{province}"
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* UPT Names */}
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-2 flex items-center gap-2">
                      🏢 UPT Names (upt_penanggung_jawab)
                    </h4>
                    <div className="bg-gray-50 p-3 rounded-lg max-h-48 overflow-y-auto">
                      <ul className="text-sm space-y-1">
                        {foreignKeyOptions.upts.map((upt, index) => (
                          <li key={index} className="text-gray-600 hover:text-gray-800 cursor-default">
                            "{upt}"
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Networks */}
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-2 flex items-center gap-2">
                      🌐 Networks (jaringan)
                    </h4>
                    <div className="bg-gray-50 p-3 rounded-lg max-h-48 overflow-y-auto">
                      <ul className="text-sm space-y-1">
                        {foreignKeyOptions.networks.map((network, index) => (
                          <li key={index} className="text-gray-600 hover:text-gray-800 cursor-default">
                            "{network}"
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <p className="text-sm text-blue-700">
                    <strong>💡 Copy and paste these exact values</strong> into your CSV file to avoid foreign key errors.
                    The names must match exactly (including capitalization and spacing).
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filter Toggle */}
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={() => setFilterOpen((prev) => !prev)}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            {filterOpen ? "Sembunyikan Filter" : "Tampilkan Filter"}
          </button>
        </div>

        {/* Combined Filter and Map Container */}
        <div className="flex bg-white p-2 rounded-xl shadow">
          {filterOpen && (
            <div className="w-80 p-4 flex-shrink-0 border-r border-gray-200">
              <h3 className="text-lg font-bold mb-4">Filter Lanjutan</h3>

              {/* Global Search Input */}
              <div className="mb-4">
                <label
                  htmlFor="search-kode"
                  className="font-semibold text-sm mb-1 block"
                >
                  Cari Data:
                </label>
                <input
                  id="search-kode"
                  type="text"
                  className="border rounded px-2 py-1 text-sm w-full"
                  placeholder="Cari nama atau kode stasiun..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              {/* TableFilters Component (Inline Accordion Mode) */}
              <TableFilters
                filters={filters}
                setFilters={setFilters}
                filterConfig={filterConfig}
                variant="inline"
              />

              {/* Action Buttons */}
              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  className="flex-1 px-3 py-2 rounded bg-green-600 hover:bg-green-700 text-white text-sm font-semibold"
                  onClick={handleExportCSV}
                >
                  Ekspor CSV
                </button>
              </div>

              {/* Station Count Display */}
              <div className="mt-3 text-center">
                <p className="text-sm text-gray-600">
                  {filteredData.length === 0
                    ? "Tidak ada stasiun ditemukan"
                    : `Menampilkan ${filteredData.length} stasiun`
                  }
                </p>
              </div>
            </div>
          )}

          {/* Map Container - Right Side */}
          <div className="flex-1 overflow-hidden shadow relative">
            <MapContainer
              center={center}
              zoom={5}
              style={{ height: "80vh", width: "100%" }}
            >
              <MapResizeHandler trigger={filterOpen} />
              <MapClickHandler onMapClick={() => setSelectedStation(null)} />

              <OsmTileLayer attribution='&copy; <a href="https://osm.org/copyright">OpenStreetMap</a> contributors' />

              {!loading &&
                filteredData.map((station) =>
                  station.lintang && station.bujur ? (
                    <Marker
                      key={station.stasiun_id}
                      position={[station.lintang, station.bujur]}
                      icon={getMarkerIcon(station, selectedStation)}
                      bubblingMouseEvents={false}
                      eventHandlers={{
                        click: () => setSelectedStation(station),
                      }}
                    />
                  ) : null
                )}
            </MapContainer>

            {/* Station Info Card - Top Right */}
            {selectedStation && (
              <div className="absolute top-4 right-4 bg-white rounded-lg shadow-lg border border-gray-200 p-4 w-64 z-[1000]">
                <div className="space-y-2">
                  <div className="font-bold text-lg text-blue-600">
                    {selectedStation.kode_stasiun}
                  </div>

                  <div className="text-sm text-gray-600">
                    {selectedStation.lokasi}, {selectedStation.provinsi}
                  </div>

                  <div className="text-sm">
                    <span className="font-medium">Network:</span>{" "}
                    {selectedStation.jaringan}
                  </div>

                  <div className="text-sm">
                    <span className="font-medium">UPT:</span>{" "}
                    {selectedStation.upt_penanggung_jawab}
                  </div>

                  <div className="text-sm">
                    <span className="font-medium">Accel (S):</span>{" "}
                    {selectedStation.accelerometer || "-"}
                  </div>

                  <div className="text-sm">
                    <span className="font-medium">Seis (S):</span>{" "}
                    {selectedStation.seismometer || "-"}
                  </div>

                  <div className="text-sm">
                    <span className="font-medium">Status:</span>{" "}
                    {selectedStation.status}
                  </div>

                  <Link
                    to={`/station-map/${selectedStation.kode_stasiun}`}
                    state={{ station: selectedStation }}
                    className="w-full mt-3 px-3 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors text-center block"
                  >
                    Show details &gt;&gt;&gt;
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Data Table Stasiun */}
        <div className="bg-white p-4 rounded-xl shadow mt-8">
          <div className="flex justify-between items-center mb-4">
            {/* Column Visibility Controls */}
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="font-medium text-gray-700 flex items-center">Show/Hide Column(s):</span>
              <ColumnVisibilityDropdown
                columns={getColumnVisibilityOptions(columns)}
                visibleColumns={visibleColumns}
                onToggleColumn={toggleColumnVisibility}
              />
            </div>
          </div>
          <div className="overflow-x-auto w-full pb-2">
            <DataTable
              columns={visibleColumnsArray}
              data={filteredData}
              showGlobalSearch={false}
            />
          </div>
        </div>

        {/* Import controls: the template and valid options only serve the CSV import */}
        {canImport && (
        <div className="bg-white p-4 rounded-xl shadow mb-4 mt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">Data Management</h2>
            <div className="flex gap-3">
              <button
                onClick={handleDownloadTemplate}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
                title="Download CSV template for bulk station creation"
              >
                <Download size={16} />
                Download Template
              </button>

              <button
                onClick={fetchForeignKeyOptions}
                className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white text-sm font-medium rounded-lg hover:bg-purple-700 transition-colors"
                title="Show valid values for foreign key fields"
              >
                <FileText size={16} />
                View Valid Options
              </button>

              <div className="relative">
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleImportCSV}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={importLoading}
                />
                <button
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                    importLoading
                      ? 'bg-gray-400 text-gray-200 cursor-not-allowed'
                      : 'bg-green-600 text-white hover:bg-green-700'
                  }`}
                  disabled={importLoading}
                  title="Import stations from CSV file"
                >
                  <Upload size={16} />
                  {importLoading ? 'Importing...' : 'Import CSV'}
                </button>
              </div>
            </div>
          </div>

          {importError && (
            <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-700 text-sm">{importError}</p>
            </div>
          )}
          {importSuccess && (
            <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-lg">
              <p className="text-green-700 text-sm">{importSuccess}</p>
            </div>
          )}

          <FieldGuidelines />
        </div>
        )}
      </MainLayout>
    </div>
  );
};

export default StationMap;
