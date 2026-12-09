import {
  AVAILABILITY_CONFIG,
  NO_DATA_RANGE,
  findAvailabilityRange,
} from "../../utilities/availability";

/** Dashboard categories: the same bands as the availability pages (utilities/availability.ts), plus "No Data". */
export const AVAILABILITY_CATEGORY_KEYS: string[] = [
  ...AVAILABILITY_CONFIG.ranges.map((range) => range.key),
  NO_DATA_RANGE.key,
];

export const getAvailabilityCategory = (value: number | null): string => {
  if (value === null || value === undefined || isNaN(value)) return NO_DATA_RANGE.key;
  return findAvailabilityRange(value).key;
};
