import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import MainLayout from "../layouts/MainLayout";
import WebicorderSection from "../components/WebicorderSection";
import StationTimeSeries from "../components/station-detail/StationTimeSeries";
import { StationSelect } from "../components/StationSelect";
import { useStationCodes } from "../hooks/useStationCodes";

/** The seven day charts are switched off at the client's request. */
const SHOW_TIME_SERIES: boolean = false;

const StationDetail = () => {
  const { stationCode } = useParams<{ stationCode: string }>();
  const navigate = useNavigate();

  // Tambahan: state untuk mengontrol select agar menampilkan nama stasiun pertama
  const [selectedStation, setSelectedStation] = useState<string | undefined>(stationCode);

  // ambil daftar stasiun dan jika URL belum berisi stationCode, langsung set default ke stasiun pertama
  const stationList = useStationCodes(stationCode, "/station", true);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <MainLayout>
      <div className="p-2 sm:p-3 space-y-4 bg-gray-50 min-h-screen">
        {/* --- Header --- */}
        <div className="flex justify-between items-start mb-3">
          <div className="flex items-center space-x-2">
            <StationSelect
              label="Stasiun"
              size="narrow"
              value={selectedStation ?? ""}
              codes={stationList}
              onSelect={(code) => {
                setSelectedStation(code);
                if (code) navigate(`/station/${code}`);
              }}
            />
          </div>
          <div className="flex flex-col items-end">
            <div className="flex space-x-1 rounded bg-gray-200 p-0.5">
              <button
                className="px-2 py-0.5 rounded text-xs font-medium text-gray-700 hover:bg-gray-300"
                onClick={() => {
                  if (stationCode) {
                    navigate(`/station-daily/${stationCode}`);
                  }
                }}
              >
                Harian
              </button>
              <button className="px-2 py-0.5 rounded text-xs font-medium bg-white shadow text-blue-600">
                Time Series
              </button>
            </div>
            {/* Last 7 Days badge commented out per client request */}
          </div>
        </div>

        {/* --- 24-Hour Waveform / Webicorder Visualization Section --- */}
        <WebicorderSection stationCode={selectedStation || stationCode} />

        {SHOW_TIME_SERIES && stationCode && <StationTimeSeries stationCode={stationCode} />}
      </div>
    </MainLayout>
  );
};

export default StationDetail;
