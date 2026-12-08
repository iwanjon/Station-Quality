import { Router } from 'express';
import { dailyLatencyReport } from '../services/latencyReport.service.js';

const router = Router();

router.get('/7days', async (req, res) => {
  try {
    res.json(await dailyLatencyReport(7));
  } catch (error) {
    console.error('Error fetching latency history:', error);
    res.status(500).json({ error: 'Failed to fetch latency history' });
  }
});

export default router;
