import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axiosServer from "../utilities/AxiosServer";

/**
 * All station codes, for the station dropdown. Without a code in the URL it redirects to the first.
 * Refetches whenever the code changes, and downloads full station records to do so (finding C5).
 * @param clearOnError  empty an already loaded list when a refetch fails
 */
export function useStationCodes(stationCode: string | undefined, basePath: string, clearOnError = false) {
  const navigate = useNavigate();
  const [codes, setCodes] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    axiosServer
      .get("/api/stasiun")
      .then((res) => {
        if (!mounted) return;
        const list: string[] = (res.data || []).map((s: { kode_stasiun: string }) => s.kode_stasiun);
        setCodes(list);
        if (!stationCode && list.length > 0) {
          navigate(`${basePath}/${list[0]}`, { replace: true });
        }
      })
      .catch(() => {
        if (mounted && clearOnError) setCodes([]);
      });
    return () => {
      mounted = false;
    };
  }, [navigate, stationCode, basePath, clearOnError]);

  return codes;
}
