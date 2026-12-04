/**
 * The communication type of a station (GSM, Idirect, VSAT-M2M, Libra, ...).
 *
 * The database has no separate field: `digitizer_komunikasi` is free text such as
 * "Nanometrics-Centaur-2019-GSM" or "Quantera-Q8-2023-Idirect", where the communication follows
 * the installation year. Returns "-" when the text has no year to split on.
 */
export const getCommunication = (digitizerKomunikasi?: string | null): string => {
  const match = digitizerKomunikasi?.match(/(?:19|20)\d\d[-_ ]*(.+)$/);
  return match?.[1].trim() || "-";
};
