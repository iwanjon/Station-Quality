// Pure helpers for the availability endpoints.
import { ISO_DATE_PATTERN, toUtcDateString } from '../utils/dates.js';

/**
 * Reads `start_date` and `end_date` from the query string.
 * Unless both are present, `defaultRange()` supplies them.
 * @returns {{ start_date: string, end_date: string } | { error: string }}
 */
export function resolveDateRange(query, defaultRange) {
  const { start_date, end_date } = query;
  if (!start_date || !end_date) return defaultRange();

  if (!ISO_DATE_PATTERN.test(start_date) || !ISO_DATE_PATTERN.test(end_date)) {
    return { error: 'Invalid date format. Use YYYY-MM-DD format for start_date and end_date' };
  }
  if (new Date(start_date) > new Date(end_date)) {
    return { error: 'start_date must be less than or equal to end_date' };
  }
  return { start_date, end_date };
}

const toRange = (start, end) => ({ start_date: toUtcDateString(start), end_date: toUtcDateString(end) });

export const lastSevenDays = () => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 7);
  return toRange(start, end);
};

export const monthToDate = () => {
  const today = new Date();
  return toRange(new Date(today.getFullYear(), today.getMonth(), 1), today);
};

// Channel keys end in the component letter, for example SHN, HHE or BHZ.
const isChannelKey = (key) => /[NEZ]$/.test(key);

/**
 * Mean availability over all channels of one upstream record. Unparsable values count as 0.
 * @param {object}  record
 * @param {object}  [options]
 * @param {boolean} [options.includeChannels]  also report which channel keys were averaged
 */
export function averageAvailability(record, { includeChannels = false } = {}) {
  const channels = Object.keys(record).filter(isChannelKey);
  if (channels.length === 0) {
    return { timestamp: record.timestamp, availability: null };
  }

  const total = channels.reduce((sum, key) => sum + (parseFloat(record[key]) || 0), 0);
  return {
    timestamp: record.timestamp,
    availability: Math.round((total / channels.length) * 100) / 100,
    ...(includeChannels && { channels }),
  };
}
