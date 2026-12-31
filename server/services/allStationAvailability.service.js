// All-station availability for a date range: the upstream API joined with the station table.
// Used by the availability controller and by the scheduler's backup warm-up.
import { Op } from 'sequelize';
import { Stasiun } from '../models/index.js';
import { loadAvailability } from './availabilitySources.js';
import { averageAvailability } from './availability.service.js';

// Like SQL `!=`, this leaves out stations without a status.
export const NOT_DISMANTLED = { [Op.ne]: 'dismantled' };

export const AVAILABILITY_CACHE_TTL = 30 * 60;

/** Cache key of the all-station body for `range`. */
export const allStationKey = (range) => `availability:v2:${range.start_date}:${range.end_date}`;

/** Thrown when the database has no stations, which no backup can fix. */
export class NoStationsError extends Error {}

/** Builds the all-station body for `range` from the upstream API and the station table. */
export const buildAllStationBody = async (range) => {
  const upstreamData = await loadAvailability(range);
  const upstreamCodes = Object.keys(upstreamData);

  const stationRows = await Stasiun.findAll({
    attributes: ['kode_stasiun'],
    where: { status: NOT_DISMANTLED },
    raw: true,
  });
  if (stationRows.length === 0) throw new NoStationsError();

  const knownCodes = new Set(stationRows.map((row) => row.kode_stasiun));
  const matched = upstreamCodes.filter((code) => knownCodes.has(code));
  const upstreamSet = new Set(upstreamCodes);
  const missing = [...knownCodes].filter((code) => !upstreamSet.has(code));

  // Stations without upstream data get one record with a null value.
  const data = {};
  for (const code of matched) {
    data[code] = upstreamData[code].map((record) => averageAvailability(record, { includeChannels: true }));
  }
  for (const code of missing) {
    data[code] = [{ timestamp: range.start_date, availability: null }];
  }

  const stationCount = matched.length + missing.length;
  const meta = {
    stationCount,
    totalRecords: Object.values(data).reduce((sum, records) => sum + records.length, 0),
    originalStationCount: upstreamCodes.length,
    originalTotalRecords: Object.values(upstreamData).reduce((sum, records) => sum + records.length, 0),
    matchedStations: matched.length,
    missingInApiStations: missing.length,
    removedStations: upstreamCodes.length - matched.length,
    dateRange: range,
  };
  const message = `Successfully integrated availability data. Total: ${stationCount} stations `
    + `(${matched.length} with data, ${missing.length} with null availability).`;
  return { message, meta, data };
};

