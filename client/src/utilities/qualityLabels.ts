export const getStatusTextEn = (result: string|null): string => {
  switch (result) {
    case "Baik": return "Good";
    case "Cukup Baik": return "Fair";
    case "Buruk": return "Poor";
    case "No Data": return "No Data";
    case "Mati": return "Mati";
    case null : return "Mati";
    default: return result;
  }
};
