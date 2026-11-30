/** Converting between station values and what the edit form's inputs hold (always text). */
import dayjs from "dayjs";

export type StationValues = Record<string, string | number | null | undefined>;
export type FormValues = Record<string, string>;

const NUMBER_FIELDS = new Set(["lintang", "bujur", "elevasi", "tahun_instalasi"]);

/** Names that the server turns into ids. It does not accept an empty one. */
const REFERENCE_FIELDS = new Set(["provinsi", "jaringan", "upt_penanggung_jawab"]);

const DATE_TIME_FIELD = "penggantian_terakhir_alat";

export const toFormValues = (station: StationValues, fields: readonly string[]): FormValues =>
  Object.fromEntries(
    fields.map((field) => {
      const value = station[field] ?? "";
      // <input type="datetime-local"> needs local time without a zone.
      if (field === DATE_TIME_FIELD && value) return [field, dayjs(value).format("YYYY-MM-DDTHH:mm")];
      return [field, String(value)];
    })
  );

/**
 * Only the fields the user changed. Sending the rest back would store the rounded coordinates the
 * server reports, and fail on values the station never had.
 */
export const changedValues = (initial: FormValues, current: FormValues): StationValues => {
  const payload: StationValues = {};
  for (const [field, text] of Object.entries(current)) {
    const value = text.trim();
    if (value === initial[field].trim()) continue;

    if (value === "") {
      if (!REFERENCE_FIELDS.has(field)) payload[field] = null;
    } else {
      payload[field] = NUMBER_FIELDS.has(field) ? Number(value) : value;
    }
  }
  return payload;
};
