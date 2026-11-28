import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import {
  REQUIRED_HEADERS,
  splitCsvLines,
  parseHeaders,
  parseStationRows,
  findExistingCodes,
  insertStations,
} from '../services/stationImport.service.js';

export const importStationsFromCSV = async (req, res) => {
  const reject = (message, extra) => {
    logger.warn(`<- [POST] /importStationsFromCSV: Failed - ${message}`, extra);
    return sendFailure(res, 400, message, extra);
  };

  try {
    logger.info('-> [POST] /importStationsFromCSV: Initiated');
    if (!req.file) return reject('No CSV file uploaded');

    const lines = splitCsvLines(req.file.buffer.toString('utf-8'));
    if (lines.length < 2) return reject('CSV file must contain at least header and one data row');

    const headers = parseHeaders(lines[0]);
    const missing = REQUIRED_HEADERS.filter((header) => !headers.includes(header));
    if (missing.length > 0) return reject(`Missing required headers: ${missing.join(', ')}`);

    const { stations, errors } = parseStationRows(headers, lines.slice(1));
    if (errors.length > 0) return reject('Validation errors found', { errors });
    if (stations.length === 0) return reject('No valid stations to import');

    const existing = await findExistingCodes(stations);
    if (existing.length > 0) return reject(`Stations already exist: ${existing.join(', ')}`);

    const insertedCount = await insertStations(stations);
    logger.info(`<- [POST] /importStationsFromCSV: Success - Imported ${insertedCount} stations`);
    res.json({ success: true, message: `Successfully imported ${insertedCount} stations`, insertedCount });
  } catch (error) {
    logger.error('<- [POST] /importStationsFromCSV: Error importing stations', { error: error.message, stack: error.stack });
    sendFailure(res, 500, 'Failed to import stations from CSV', { error: error.message });
  }
};
