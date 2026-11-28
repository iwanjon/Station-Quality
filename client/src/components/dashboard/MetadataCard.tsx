import { useEffect, useState, memo } from "react";
import axiosServer from "../../utilities/AxiosServer";
import { InfoCard } from "./InfoCard";

// --- MEMOIZED CARDS ---

export const MetadataCard = memo(() => {
  const [recentUpdates, setRecentUpdates] = useState<
    { kode_stasiun: string }[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchRecentUpdates = async () => {
      try {
        setIsLoading(true);

        const response = await axiosServer.get(
          "/api/stasiun/public/recent-updates"
        );

        if (
          response.data.success &&
          Array.isArray(response.data.data)
        ) {
          setRecentUpdates(response.data.data);
        } else {
          setRecentUpdates([]);
        }
      } catch (error) {
        console.error(
          "Gagal mengambil recent updates metadata:",
          error
        );
        setRecentUpdates([]);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchRecentUpdates();
  }, []);

  return (
    <InfoCard title="Metadata" className="min-h-[150px]">
      <div className="flex-1 w-full text-left text-sm text-gray-800">
        <p className="font-semibold text-xs mb-2">
          Recent updates:
        </p>

        {isLoading ? (
          <div className="flex items-center justify-center min-h-[48px]">
            <p className="text-xs text-gray-500">Loading...</p>
          </div>
        ) : recentUpdates.length > 0 ? (
          <ul className="grid grid-rows-3 grid-flow-col auto-cols-fr gap-x-3 gap-y-1 list-disc list-inside">
            {recentUpdates.map((station) => (
              <li
                key={station.kode_stasiun}
                className="text-xs text-gray-700"
              >
                {station.kode_stasiun}
              </li>
            ))}
          </ul>
        ) : (
          <p className="italic text-xs text-gray-500">
            No recent updates.
          </p>
        )}
      </div>
    </InfoCard>
  );
});
