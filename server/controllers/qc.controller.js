// Daily quality control data from the upstream API.
import dayjs from 'dayjs';
import { cached, cachedEntry } from '../utils/cacheHelper.js';
import { fetchQCDetail, fetchQCSummary, readQCSummary, fetchQCSiteDetail } from '../services/externalApi.js';
import { withBackup, setSourceHeaders } from '../services/upstreamBackup.js';

const HOUR = 3600;
const DAY = 86400;
const LOOKBACK_DAYS = [1, 2, 3, 4, 5, 6, 7]; // yesterday back to a week ago
const RESULT_LABELS = new Map([['Baik', 'Good'], ['Cukup Baik', 'Fair'], ['Buruk', 'Poor']]);

const daysAgo = (days) => dayjs().subtract(days, 'day');
const apiDate = (days) => daysAgo(days).format('YYYY-MM-DD');

const cachedDetail = (stationId, date) =>
  cached(`qc:${stationId}:${date}`, HOUR, () => fetchQCDetail(stationId, date));

const nonEmpty = (data) => Array.isArray(data) && data.length > 0;

/** The QC summary of `date`, or a backup (services/upstreamBackup.js). */
const summaryWithBackup = (date, ttl) => withBackup({
  kind: 'qc-summary',
  id: date,
  date,
  load: () => readQCSummary(date, ttl),
  loadDate: (day) => readQCSummary(day),
  hasData: nonEmpty,
});

/** Sends the summary array; where it came from is in the `X-Data-*` headers. */
const respondWithSummary = async (res, date, ttl) => {
  try {
    const { data, info } = await summaryWithBackup(date, ttl);
    setSourceHeaders(res, info);
    res.json(data);
  } catch (err) {
    console.error('Error in /summary:', err);
    res.status(500).json({ error: 'Failed to fetch QC summary' });
  }
};

/** Always answers with an array; `site_quality: "-"` means there is no data. */
export const getSiteDetail = async (req, res) => {
  const { code } = req.params;
  const empty = [{ code, site_quality: '-' }];
  try {
    const { data, info } = await withBackup({
      kind: 'qc-site',
      id: code,
      load: () => cachedEntry(`qc-sitedetail:${code}`, DAY, () => fetchQCSiteDetail(code)),
      hasData: nonEmpty,
    });
    setSourceHeaders(res, info);
    res.json(Array.isArray(data) && data.length > 0 ? data : empty);
  } catch (err) {
    console.error(`Error in /site/detail/${code}:`, err);
    res.status(500).json(empty);
  }
};

/** Good, Fair, Poor or No Data for each of the last seven days, oldest first. */
export const getSevenDaySummary = async (req, res) => {
  const { stationCode } = req.params;
  try {
    const results = await cached(`qc-summary-7days:${stationCode}`, HOUR, async () => {
      const summaries = await Promise.allSettled(LOOKBACK_DAYS.map((days) => fetchQCSummary(apiDate(days))));
      return summaries
        .map((summary, index) => {
          // `value` is undefined for a failed day, which therefore reads as No Data.
          const entry = summary.value ? summary.value.find((s) => s.code === stationCode) : undefined;
          return {
            date: daysAgo(LOOKBACK_DAYS[index]).format('DD-MMM'),
            status: RESULT_LABELS.get(entry?.result) ?? 'No Data',
          };
        })
        .reverse();
    });
    res.json(results);
  } catch (err) {
    console.error(`Error in /summary/7days/${stationCode}:`, err);
    res.status(500).json({ error: 'Failed to fetch 7 days QC summary' });
  }
};

/** Channel metrics of the last seven days. Days the upstream answers 404 for are skipped. */
export const getSevenDayDetail = async (req, res) => {
  const { stationId } = req.params;
  try {
    const results = [];
    for (const days of LOOKBACK_DAYS) {
      const date = apiDate(days);
      try {
        const data = await cachedDetail(stationId, date);
        if (data && data.length > 0) {
          results.push(...data.map((item) => ({ date, ...item })));
        }
      } catch (err) {
        if (err.response?.status !== 404) throw err;
        console.warn(`⚠️ Data not found for ${stationId} at ${date}`);
      }
    }
    results.sort((a, b) => new Date(a.date) - new Date(b.date));
    res.json(results);
  } catch (err) {
    console.error('Error in /data/detail/7days:', err);
    res.status(500).json({ error: 'Failed to fetch 7 days QC detail' });
  }
};

export const getDetail = async (req, res) => {
  const { stationId, date } = req.params;
  try {
    res.json(await cachedDetail(stationId, date));
  } catch (err) {
    console.error('Error in /data/detail:', err);
    res.status(500).json({ error: 'Failed to fetch QC detail' });
  }
};

/** Signed-in variant: an unusable `ttl` is silently ignored. */
export const getSummary = (req, res) => {
  const ttl = req.query.ttl ? parseInt(req.query.ttl) : null;
  return respondWithSummary(res, req.params.date, ttl);
};

/** Anonymous variant: `ttl` must be a positive integer. */
export const getPublicSummary = (req, res) => {
  const ttl = req.query.ttl ? Number.parseInt(String(req.query.ttl), 10) : null;
  if (ttl !== null && (!Number.isInteger(ttl) || ttl <= 0)) {
    return res.status(400).json({ error: 'ttl must be a positive integer' });
  }
  return respondWithSummary(res, req.params.date, ttl);
};

/** Returns the whole summary of the date; the station code in the path is not used. */
export const getSummaryForStation = (req, res) => {
  const { date } = req.params;
  return respondWithSummary(res, date, null);
};
