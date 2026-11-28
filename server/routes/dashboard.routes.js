import { Router } from 'express';
import { fetchSLMONLastStatus } from '../services/externalApi.js';

const router = Router();

router.get('/slmon/laststatus', async (req, res) => {
  try {
    res.json(await fetchSLMONLastStatus());
  } catch {
    res.status(500).json({ error: 'Gagal mengambil data SLMON Last Status' });
  }
});

export default router;
