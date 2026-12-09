/**
 * The QC API's daily `result` is Baik, Cukup Baik, Buruk or Mati (score 0: the station sends no
 * usable data). A station missing from the day's summary has no result at all: that is "no data",
 * which is not the same as Mati. Indonesian pages show Mati and NO_DATA_LABEL; the English
 * Dashboard shows "Off" and "No Data".
 */

/** Indonesian label for a station without a QC result on that day. */
export const NO_DATA_LABEL = "Tidak Ada Data";

export const getStatusTextEn = (result: string | null): string => {
  switch (result) {
    case "Baik": return "Good";
    case "Cukup Baik": return "Fair";
    case "Buruk": return "Poor";
    case "Mati": return "Off";
    case null:
    case "":
    case "No Data": return "No Data";
    default: return result;
  }
};
