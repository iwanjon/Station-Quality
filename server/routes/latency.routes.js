import { Router } from 'express';
import { fetchLatencyDetail } from '../services/externalApi.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router);

router.get('/metadata/latency/:sta_code/:channel', async (req, res) => {
  const { sta_code, channel } = req.params;
  try {
    res.json(await fetchLatencyDetail(sta_code, channel));
  } catch (err) {
    console.error(`Error fetching latency data for ${sta_code}:`, err.message);
    // Pass the upstream status and body through.
    if (err.response) {
      return res.status(err.response.status).json(err.response.data || { error: 'Failed to fetch latency data' });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
