import { QUALITY_CATEGORIES } from "./qualityCategory";

/**
 * The accelerometer status the server derives from the station history: "active" while an in-use
 * row measures acceleration (input unit M/S**2), else "inactive". Badge tints are the quality ones.
 */
export type AccelerometerStatus = "active" | "inactive";

const tint = (key: string) => QUALITY_CATEGORIES.find((c) => c.key === key)!;

export const ACCELEROMETER_STATUS: Record<AccelerometerStatus, { label: string; soft: string; softText: string }> = {
  active: { label: "Active", soft: tint("Good").soft, softText: tint("Good").softText },
  inactive: { label: "Inactive", soft: tint("No Data").soft, softText: tint("No Data").softText },
};

export const accelerometerStatusLabel = (status: string | null | undefined): string =>
  ACCELEROMETER_STATUS[status as AccelerometerStatus]?.label ?? "-";
