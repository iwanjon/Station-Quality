import { Router } from 'express';
import dayjs from 'dayjs';
import pool from '../config/database.js';

const router = Router();

// A station is OFF when latency1 is missing or the smallest of its first three latencies is a day
// or more.
const IS_OFF = '(latency1 IS NULL OR LEAST(latency1, latency2, latency3) >= 86400)';

// Counted per day from the newest record of each station.
const DAILY_ON_OFF = `
  SELECT
    recorded_date AS date,
    SUM(CASE WHEN NOT ${IS_OFF} THEN 1 ELSE 0 END) AS 'ON',
    SUM(CASE WHEN ${IS_OFF} THEN 1 ELSE 0 END) AS 'OFF'
  FROM (
    SELECT *,
      DATE(recorded_at) AS recorded_date,
      ROW_NUMBER() OVER (PARTITION BY sta, DATE(recorded_at) ORDER BY recorded_at DESC) AS rn
    FROM latency_history
    WHERE DATE(recorded_at) >= ?
  ) daily_data
  WHERE rn = 1
  GROUP BY recorded_date
  ORDER BY recorded_date ASC`;

router.get('/7days', async (req, res) => {
  try {
    const since = dayjs().subtract(7, 'day').format('YYYY-MM-DD');
    const [rows] = await pool.query(DAILY_ON_OFF, [since]);
    res.json(rows.map((row) => ({
      date: dayjs(row.date).format('YYYY-MM-DD'),
      ON: Number(row.ON) || 0,
      OFF: Number(row.OFF) || 0,
    })));
  } catch (error) {
    console.error('Error fetching latency history:', error);
    res.status(500).json({ error: 'Failed to fetch latency history' });
  }
});

export default router;
