import { computeRowAverage } from "../../utilities/availability";
import { type APIResponse, type StationMetadata, type Station, type DateRange, type ViewMode } from "./types";

// Return the daily values for a specific year-month (used for the daily Rata-Rata column).
export function getDailyValuesForMonth(
  dailyData: Record<string, number | null>,
  year: number,
  month: number
): (number | null)[] {
  const monthStr = String(month + 1).padStart(2, "0");
  const prefix = `${year}-${monthStr}-`;
  return Object.entries(dailyData)
    .filter(([key]) => key.startsWith(prefix))
    .map(([, value]) => value);
}

// Function to process API response, calculate monthly averages, and preserve daily records
export function processStationData(
  apiResponse: APIResponse,
  selectedRange: DateRange,
  stationMetaMap: Map<string, StationMetadata>
): Station[] {
  const stations: Station[] = [];
  let id = 1;

  if (!apiResponse || !apiResponse.data) return stations;

  Object.entries(apiResponse.data).forEach(([stationCode, stationData]) => {
    if (!Array.isArray(stationData)) return;

    const validData = stationData.filter(record => record && record.availability !== null);
    const totalDays = stationData.length;
    const availableDays = validData.length;
    const missingDays = totalDays - availableDays;

    const monthlyData: Record<string, number | null> = {};
    const dailyData: Record<string, number | null> = {};

    // Build dictionary of daily records: "YYYY-MM-DD" -> percentage
    stationData.forEach(record => {
      if (!record || !record.timestamp) return;
      const dateKey = record.timestamp.split("T")[0];
      dailyData[dateKey] = record.availability !== null && record.availability !== undefined
        ? Math.round(Number(record.availability) * 100) / 100
        : null;
    });

    const currentDate = new Date(selectedRange.startYear, selectedRange.startMonth, 1);
    const endDate = new Date(selectedRange.endYear, selectedRange.endMonth, 1);

    while (currentDate <= endDate) {
      const targetYear = currentDate.getFullYear();
      const targetMonth = currentDate.getMonth();
      const monthKey = `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}`;

      const monthData = stationData.filter(record => {
        if (!record || !record.timestamp) return false;
        // Parse date from "YYYY-MM-DD" safely without timezone issues
        const parts = record.timestamp.split("T")[0].split("-");
        if (parts.length >= 2) {
          const recYear = parseInt(parts[0], 10);
          const recMonth = parseInt(parts[1], 10) - 1;
          return recYear === targetYear && recMonth === targetMonth;
        }
        return false;
      });

      const validMonthData = monthData.filter(record => record.availability !== null && record.availability !== undefined);
      if (validMonthData.length > 0) {
        const sum = validMonthData.reduce((acc, record) => acc + (Number(record.availability) || 0), 0);
        monthlyData[monthKey] = Math.round((sum / validMonthData.length) * 100) / 100;
      } else {
        monthlyData[monthKey] = null;
      }

      currentDate.setMonth(currentDate.getMonth() + 1);
    }

    const meta = stationMetaMap.get(stationCode);

    stations.push({
      id: id++,
      kode: stationCode,
      prioritas: meta?.prioritas || "-",
      upt_penanggung_jawab: meta?.upt_penanggung_jawab || "-",
      provinsi: meta?.provinsi || "-",
      jaringan: meta?.jaringan || "-",
      monthlyData,
      dailyData,
      totalDays,
      availableDays,
      missingDays
    });
  });

  return stations;
}

// Compute the row-average availability for a station based on the active view mode.
export function getStationRowAverage(
  station: Station,
  viewMode: ViewMode,
  dailyMonth: { year: number; month: number }
): number | null {
  if (viewMode === "monthly") {
    return computeRowAverage(Object.values(station.monthlyData));
  }
  return computeRowAverage(
    getDailyValuesForMonth(station.dailyData, dailyMonth.year, dailyMonth.month)
  );
}
