import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import MainLayout from "../layouts/MainLayout";
import { StationSelect } from "../components/StationSelect";
import { useStationCodes } from "../hooks/useStationCodes";

const PerformanceDetail: React.FC = () => {
  const { stationCode } = useParams<{ stationCode: string }>();
  const navigate = useNavigate();

  const [selectedStation, setSelectedStation] = useState<string | undefined>(stationCode);
  const [isTransitioning, setIsTransitioning] = useState<boolean>(false);

  const stationList = useStationCodes(stationCode, "/performance-detail");

  useEffect(() => {
    if (stationCode) {
      setSelectedStation(stationCode);
      setIsTransitioning(false);
    }
  }, [stationCode]);

  // DIHAPUS: Blok ini tidak diperlukan lagi karena gambar ada di /public

  const plotSpecs = [
    { folder: 'mean_resP_map', title: 'Mean resP amp', fileName: (code: string) => `${code}_mean_resP_amp.png` },
    { folder: 'resP_azi', title: 'resP azimuth', fileName: (code: string) => `${code}_resP_azi.png` },
    { folder: 'resP_date', title: 'resP date', fileName: (code: string) => `${code}_resP_date.png` },
    { folder: 'resP_distance', title: 'resP distance', fileName: (code: string) => `${code}_resP_distance.png` },
    { folder: 'resS_azi', title: 'resS azimuth', fileName: (code: string) => `${code}_resS_azi.png` },
    { folder: 'resS_date', title: 'resS date', fileName: (code: string) => `${code}_resS_date.png` },
    { folder: 'resS_distance', title: 'resS distance', fileName: (code: string) => `${code}_resS_distance.png` },
    { folder: 'SP_dt', title: 'SP dt', fileName: (code: string) => `${code}_SP_dt.png` },
  ];

  const getPlotUrl = (code: string | undefined, folder: string, fileNamePattern: (code: string) => string): string | null => {
    if (!code) return null;
    const fileName = fileNamePattern(code.toUpperCase());
    // URL langsung mengarah ke path di dalam folder public
    return `/plot/${folder}/${fileName}`;
  };

  return (
    <MainLayout>
      <div className="p-3 bg-gray-50 min-h-screen">
        <div className="flex items-start mb-3">
          <div className="flex items-center space-x-3">
            <StationSelect
              label="Station"
              size="wide"
              value={selectedStation ?? ""}
              codes={stationList}
              onSelect={(code) => {
                setIsTransitioning(true);
                if (code) navigate(`/performance-detail/${code}`);
              }}
            />
          </div>
        </div>

        <div className="bg-white rounded-lg shadow p-4">
          {/* Tata letak 3-3-2 Anda tetap dipertahankan */}
          {(() => {
            const row1 = plotSpecs.slice(0, 3);
            const row2 = plotSpecs.slice(3, 6);
            const row3 = plotSpecs.slice(6, 8);

            const renderTile = (spec: { folder: string; title: string; fileName: (code: string) => string }) => {
              const codeForLookup = selectedStation || stationCode;

              const src = getPlotUrl(codeForLookup, spec.folder, spec.fileName);

              return (
                <div key={spec.folder} className="flex flex-col items-stretch gap-2">
                  <div className="text-sm font-semibold text-gray-700 text-center">{spec.title}</div>
                  <div className="bg-gray-50 p-2 rounded border border-gray-200 flex items-center justify-center h-56">
                    {isTransitioning ? (
                      <div className="text-xs text-gray-500">Memuat Gambar...</div>
                    ) : src ? (
                      <img src={src} alt={`${codeForLookup} ${spec.title}`} className="max-w-full max-h-full object-contain" />
                    ) : (
                      <div className="text-xs text-gray-400">Gambar tidak ditemukan</div>
                    )}
                  </div>
                </div>
              );
            };

            return (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {row1.map(renderTile)}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {row2.map(renderTile)}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {row3.map(renderTile)}
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </MainLayout>
  );
};

export default PerformanceDetail;
