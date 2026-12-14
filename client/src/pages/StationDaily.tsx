import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import axiosServer from '../utilities/AxiosServer';
import { MapContainer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import dayjs from "dayjs";
import { normalizeSiteQuality, getSiteQualityBadgeStyle } from '../utilities/siteQuality';
import { triangleIcon } from "../utilities/mapIcons";
import { type StationData, type SiteQualityData, type StationStatusData } from "../components/station-daily/types";
import { normalizeStatusResult, getStatusBadgeStyle, getMarkerColorByResult } from "../components/station-daily/status";
import { ResetMapView } from "../components/station-daily/ResetMapView";
import { ImageLoader } from "../components/station-daily/ImageLoader";
import { CHANNEL_PRIORITIES, CHANNELS_API } from "../utilities/channels";
import { OsmTileLayer } from "../components/map/OsmTileLayer";
import { StationSelect } from "../components/StationSelect";

type DailyQcRow = { channel: string } & Record<string, string | number | null>;

const StationDaily = () => {
  const { stationCode } = useParams<{ stationCode: string }>();
  const navigate = useNavigate();
  const [stationList, setStationList] = useState<string[]>([]);
  const [selectedStation, setSelectedStation] = useState(stationCode || '');
  const [stationMeta, setStationMeta] = useState<StationData | null>(null);
  const yesterday = dayjs().subtract(1, "day").format("YYYY-MM-DD");
  const [selectedDate, setSelectedDate] = useState(yesterday);
  const [tableData, setTableData] = useState<DailyQcRow[]>([]);
  const [loadingTable, setLoadingTable] = useState(false);
  const [siteQualityData, setSiteQualityData] = useState<SiteQualityData | null>(null);
  const [, setLoadingSiteQuality] = useState(true);

  // State for Station Status table and header summary
  const [allStationsStatus, setAllStationsStatus] = useState<StationStatusData[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Fast memoized lookup to avoid unnecessary re-renders and smooth performance
  const stationStatusData = useMemo(() => {
    if (!selectedStation || allStationsStatus.length === 0) return null;
    return allStationsStatus.find((d) => d.code === selectedStation) || null;
  }, [selectedStation, allStationsStatus]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [stationCode]);

  useEffect(() => {
    axiosServer.get("/api/stasiun").then((res) => {
      const stations: StationData[] = res.data || [];
      const codes = stations.map((s) => s.kode_stasiun);
      setStationList(codes);

      if (!stationCode && codes.length > 0) {
        setSelectedStation(codes[0]);
        navigate(`/station-daily/${codes[0]}`);
      }

      const currentStationCode = stationCode || codes[0];
      const meta = stations.find((s) => s.kode_stasiun === currentStationCode);
      if (meta) setStationMeta(meta);

    }).catch(() => setStationList([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!stationCode) return;
    setSelectedStation(stationCode);

    axiosServer.get("/api/stasiun").then((res) => {
      const stations: StationData[] = res.data || [];
      const meta = stations.find((s) => s.kode_stasiun === stationCode);
      if (meta) setStationMeta(meta);
    });

  }, [stationCode]);

  useEffect(() => {
    if (!stationCode) return;
    setLoadingSiteQuality(true);
    axiosServer.get(`/api/qc/site/detail/${stationCode}`)
      .then((res) => {
        if (res.data && res.data.length > 0) {
          setSiteQualityData(res.data[0]);
        } else {
          setSiteQualityData(null);
        }
      })
      .catch((err) => {
        console.error("Gagal mengambil data Site Quality:", err);
        setSiteQualityData(null);
      })
      .finally(() => {
        setLoadingSiteQuality(false);
      });
  }, [stationCode]);

  useEffect(() => {
    if (!selectedStation || !selectedDate) { setTableData([]); return; }
    setLoadingTable(true);
    axiosServer.get<DailyQcRow[]>(`/api/qc/data/detail/${selectedStation}/${selectedDate}`).then((res) => {
      const data = res.data || [];
      const availableChannels = data.map((d) => d.channel);

      // Find the highest priority channel group available in the response
      let activeChannels = ["SHE", "SHN", "SHZ"]; // Fallback default
      for (const group of CHANNEL_PRIORITIES) {
        if (group.some(ch => availableChannels.includes(ch))) {
          activeChannels = group;
          break;
        }
      }

      const rows = activeChannels.map((ch) => {
        const rowData = data.find((d) => d.channel === ch);
        return rowData ?? { channel: ch };
      });
      setTableData(rows);
    }).catch(() => setTableData([])).finally(() => setLoadingTable(false));
  }, [selectedStation, selectedDate]);

  // 1. Fetch data dari API HANYA ketika tanggal (selectedDate) berubah
  useEffect(() => {
    if (!selectedDate) {
      setAllStationsStatus([]);
      return;
    }
    setLoadingStatus(true);

    axiosServer.get(`/api/qc/summary/${selectedDate}/${selectedStation}`)
      .then((res) => {
        const dataArray: StationStatusData[] = res.data || [];
        setAllStationsStatus(dataArray); // Store all stations summary data for selected date
      })
      .catch((err) => {
        console.error("Gagal mengambil data status stasiun:", err);
        setAllStationsStatus([]);
      })
      .finally(() => {
        setLoadingStatus(false);
      });
  }, [selectedDate, selectedStation]);

  useEffect(() => { setSelectedDate(dayjs().subtract(1, "day").format("YYYY-MM-DD")); }, [selectedStation]);

  const handleStationChange = (newStationCode: string) => {
    if (newStationCode !== stationCode) {
      navigate(`/station-daily/${newStationCode}`);
    }
  };

  const ChartGridSection = ({ title, children }: { title: string; children: React.ReactNode; }) => (
    <div className="mb-4 bg-white p-2 rounded-lg shadow">
      <h2 className="text-base font-bold mb-2 text-gray-800">{title}</h2>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">{children}</div>
    </div>
  );

  const ImagePanel = ({
    children,
    heightClass = "h-[180px]",
  }: {
    children: React.ReactNode;
    heightClass?: string;
  }) => (
    <div className="flex flex-col items-center w-full h-full">
      <div
        className={`w-full ${heightClass} flex items-center justify-center bg-gray-50 rounded-md border border-gray-300 shadow p-1 transition-all`}
      >
        {children}
      </div>
    </div>
  );

  const chartsData = CHANNELS_API.flatMap(ch => [
    { type: 'signal', channel: ch },
    { type: 'psd', channel: ch },
  ]);

  const signalCharts = chartsData.filter(c => c.type === "signal");
  const psdCharts = chartsData.filter(c => c.type === "psd");

  const simpleTableColumns = [
    { accessorKey: "channel", header: "Channel" },
    { accessorKey: "rms", header: "RMS" },
    { accessorKey: "amplitude_ratio", header: "Amp. Ratio" },
    { accessorKey: "num_gap", header: "Gaps" },
    { accessorKey: "num_overlap", header: "Overlaps" },
    { accessorKey: "num_spikes", header: "Spikes" },
    { accessorKey: "linear_dead_channel", header: "Linear Dead" },
    { accessorKey: "gsn_dead_channel", header: "GSN Dead" },
    { accessorKey: "sp_percentage", header: "% Short Period" },
    { accessorKey: "bw_percentage", header: "% Body Wave" },
    { accessorKey: "lp_percentage", header: "% Long Period" },
    { accessorKey: "perc_below_nlnm", header: "% Below NLNM" },
    { accessorKey: "perc_above_nhnm", header: "% Above NHNM" },
  ];

  return (
    <MainLayout>
      <div className="p-2 sm:p-3 space-y-4 bg-gray-50 min-h-screen">
        <header className="flex justify-between items-start mb-2">
          <div className="flex items-center space-x-2">
            <StationSelect
              label="Stasiun"
              size="narrow"
              value={selectedStation}
              codes={stationList}
              onSelect={handleStationChange}
              showLoading={false}
            />

            {/* Daily Quality Summary Badge (replaces Site Quality badge; hidden when loading or empty) */}
            {!loadingStatus && stationStatusData && stationStatusData.result && (
              <div
                className={`min-w-[90px] rounded px-3 py-2 text-sm font-semibold flex items-center justify-center ${getStatusBadgeStyle(
                  normalizeStatusResult(stationStatusData.result)
                )}`}
              >
                {normalizeStatusResult(stationStatusData.result)}
              </div>
            )}
          </div>
          <div className="flex flex-col items-end">
            <div className="flex space-x-1 rounded bg-gray-200 p-0.5">
              <button className="px-2 py-0.5 rounded text-xs font-medium bg-white shadow text-blue-600">Harian</button>
              <Link to={`/station/${selectedStation}`} className="px-2 py-0.5 rounded text-xs font-medium text-gray-700 hover:bg-gray-300">Time Series</Link>
            </div>
            <div className="mt-1">
              <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="px-2 py-0.5 bg-blue-100 text-blue-800 text-xs font-semibold rounded border-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-7 gap-2">
          <div className="bg-white p-2 rounded-lg shadow-md space-y-4 lg:col-span-3 ml-2">
            {/* Station Information */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <h2 className="text-sm font-bold text-gray-800">Informasi Stasiun</h2>
              </div>
              <table className="w-full border border-gray-300 text-xs">
                <tbody>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300 w-1/2">Kode Stasiun</td>
                    <td className="px-2 py-1">{stationMeta?.kode_stasiun ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">Jaringan</td>
                    <td className="px-2 py-1">{stationMeta?.jaringan ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">Prioritas</td>
                    <td className="px-2 py-1">{stationMeta?.prioritas ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">Lokasi</td>
                    <td className="px-2 py-1">{stationMeta?.lokasi ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">Provinsi</td>
                    <td className="px-2 py-1">{stationMeta?.provinsi ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">UPT</td>
                    <td className="px-2 py-1">{stationMeta?.upt_penanggung_jawab ?? '-'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {/* Site Quality Analysis */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <h2 className="text-sm font-bold text-gray-800">Analisis Kualitas Site</h2>
              </div>
              <table className="w-full border border-gray-300 text-xs">
                <tbody>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300 w-1/2">Site Akhir</td>
                    <td className="px-2 py-1">
                      {siteQualityData?.site_quality && normalizeSiteQuality(siteQualityData.site_quality) !== "-" ? (
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${getSiteQualityBadgeStyle(normalizeSiteQuality(siteQualityData.site_quality))}`}>
                          {normalizeSiteQuality(siteQualityData.site_quality)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">Geologi</td>
                    <td className="px-2 py-1">{siteQualityData?.geology ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">VS30</td>
                    <td className="px-2 py-1">{siteQualityData?.vs30 ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">Fotovoltaik</td>
                    <td className="px-2 py-1">{siteQualityData?.photovoltaic ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">HVSR</td>
                    <td className="px-2 py-1">{siteQualityData?.hvsr ?? '-'}</td>
                  </tr>
                  <tr>
                    <td className="px-2 py-1 font-medium bg-gray-50 border-r border-gray-300">PSD</td>
                    <td className="px-2 py-1">{siteQualityData?.psd ?? '-'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          {/* Map diperkecil */}
          <div className="bg-white p-2 rounded-lg shadow-md lg:col-span-4 flex flex-col">
            <div className="flex justify-between items-center mb-2">
              <h2 className="text-sm font-bold text-gray-800">Peta Lokasi Stasiun</h2>
            </div>
            <div className="w-full h-full rounded min-h-[180px] flex-1">
              {stationMeta && stationMeta.lintang && stationMeta.bujur ? (
                <MapContainer
                  center={[stationMeta.lintang, stationMeta.bujur]}
                  zoom={16}
                  className="w-full h-[180px] rounded"
                  style={{ minHeight: 180, height: "100%" }}
                >
                  <ResetMapView center={[stationMeta.lintang, stationMeta.bujur]} zoom={16} />
                  <OsmTileLayer />
                  <Marker position={[stationMeta.lintang, stationMeta.bujur]} icon={triangleIcon(getMarkerColorByResult(stationStatusData?.result))}>
                    <Popup><b>Stasiun: {stationMeta.kode_stasiun}</b></Popup>
                  </Marker>
                </MapContainer>
              ) : (
                <div className="w-full h-[180px] bg-gray-200 flex items-center justify-center rounded">
                  <p className="text-gray-500 text-xs">[Peta tidak tersedia]</p>
                </div>
              )}
            </div>
          </div>
        </main>

        <ChartGridSection title="Gambar Sinyal">
          {signalCharts.map((chart) => {
            const imageUrlPath = `/api/qc/data/signal/${selectedDate}/${selectedStation}/${chart.channel}`;
            return (
              <ImagePanel key={`${chart.type}-${chart.channel}`}>
                {selectedStation && selectedDate ? (
                  <ImageLoader srcUrl={imageUrlPath} alt={`Signal for ${selectedStation} on ${selectedDate} channel ${chart.channel}`} />
                ) : (<p className="text-gray-400 text-xs">Pilih stasiun dan tanggal.</p>)}
              </ImagePanel>
            );
          })}
        </ChartGridSection>

        <ChartGridSection title="Gambar PSD">
          {psdCharts.map((chart) => {
            const imageUrlPath = `/api/qc/data/psd/${selectedDate}/${selectedStation}/${chart.channel}`;
            return (
              <ImagePanel
                key={`${chart.type}-${chart.channel}`}
                heightClass="h-[360px] sm:h-[380px] lg:h-[400px]"
              >
                {selectedStation && selectedDate ? (
                  <ImageLoader srcUrl={imageUrlPath} alt={`PSD for ${selectedStation} on ${selectedDate} channel ${chart.channel}`} />
                ) : (<p className="text-gray-400 text-xs">Pilih stasiun dan tanggal.</p>)}
              </ImagePanel>
            );
          })}
        </ChartGridSection>

        {/* --- Station Status Summary Section --- */}
        <section className="bg-white p-2 rounded-lg shadow overflow-x-auto mb-4">
          <h2 className="text-base font-bold mb-2 text-gray-800">Ringkasan Status Stasiun</h2>
          {loadingStatus ? (
            <div className="text-center text-gray-500 py-4 text-sm">Memuat data status...</div>
          ) : stationStatusData ? (
            <div className="overflow-x-auto">
              <table className="min-w-full border border-gray-300 text-center table-fixed">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="border border-gray-300 p-2 text-sm font-semibold w-24">Date</th>
                    <th className="border border-gray-300 p-2 text-sm font-semibold w-24">Quality (%)</th>
                    <th className="border border-gray-300 p-2 text-sm font-semibold w-24">Result</th>
                    <th className="border border-gray-300 p-2 text-sm font-semibold">Details</th>
                    <th className="border border-gray-300 p-2 text-sm font-semibold w-32">Communication</th>
                    <th className="border border-gray-300 p-2 text-sm font-semibold w-40">Digitizer</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="hover:bg-gray-50">
                    <td className="border border-gray-300 p-2 text-sm">
                      {dayjs(stationStatusData.date).format('YYYY-MM-DD')}
                    </td>
                    <td className="border border-gray-300 p-2 text-sm">
                      {stationStatusData.quality_percentage}%
                    </td>
                    <td className="border border-gray-300 p-2 text-sm">
                      <span className={
                        `px-2 py-1 rounded text-xs font-semibold whitespace-nowrap ` +
                        (normalizeStatusResult(stationStatusData.result) === 'Mati' ? 'bg-red-100 text-red-800' :
                          normalizeStatusResult(stationStatusData.result) === 'Buruk' ? 'bg-orange-100 text-orange-800' :
                            normalizeStatusResult(stationStatusData.result) === 'Cukup Baik' ? 'bg-yellow-100 text-yellow-800' :
                              'bg-green-100 text-green-800')
                      }>
                        {normalizeStatusResult(stationStatusData.result)}
                      </span>
                    </td>
                    <td className="border border-gray-300 p-2 text-sm text-left">
                      {stationStatusData.details || '-'}
                    </td>
                    <td className="border border-gray-300 p-2 text-sm">
                      {stationStatusData.communication || '-'}
                    </td>
                    <td className="border border-gray-300 p-2 text-sm">
                      {stationStatusData.digitizer || '-'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center text-gray-500 py-4 text-sm border border-gray-300 rounded bg-gray-50">
              Tidak ada data status tersedia
            </div>
          )}
        </section>

        <section className="bg-white p-2 rounded-lg shadow overflow-x-auto">
          <h2 className="text-base font-bold mb-2 text-gray-800">Detail Saluran</h2>
          {loadingTable ? (
            <div className="text-center text-gray-500 py-4 text-sm">Memuat data...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border border-gray-300 text-center table-fixed">
                <thead className="bg-gray-50">
                  <tr>
                    {simpleTableColumns.map((col) => (
                      <th
                        key={col.accessorKey}
                        className="border border-gray-300 p-2 text-sm font-semibold"
                      >
                        {col.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableData && tableData.length > 0 ? (
                    tableData.map((row, idx) => {
                      return (
                        <tr key={idx} className="hover:bg-gray-50">
                          {simpleTableColumns.map((col) => (
                            <td key={col.accessorKey} className="border border-gray-300 p-2 text-sm">
                              {row && row[col.accessorKey] !== undefined && row[col.accessorKey] !== null
                                ? row[col.accessorKey]
                                : "-"}
                            </td>
                          ))}
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={simpleTableColumns.length} className="text-center p-4 text-gray-500 text-sm">
                        Tidak ada data tersedia
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </MainLayout>
  );
};

export default StationDaily;
