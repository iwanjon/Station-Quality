// PSD and signal plots streamed from the upstream API. Mounted both with and without login.
import { Router } from 'express';
import { fetchPsdImage, fetchSignalImage } from '../services/externalApi.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router);

const streamImage = (label, fetchImage) => async (req, res) => {
  try {
    const { date_str, code, channel } = req.params;
    const image = await fetchImage(date_str, code, channel);
    res.setHeader('Content-Type', 'image/png');
    image.data.pipe(res);
  } catch (err) {
    console.error(`Error in ${label} image route:`, err.message);
    res.status(err.response ? err.response.status : 500).json({ error: `Failed to fetch ${label} image` });
  }
};

router.get('/data/psd/:date_str/:code/:channel', streamImage('PSD', fetchPsdImage));
router.get('/data/signal/:date_str/:code/:channel', streamImage('Signal', fetchSignalImage));

export default router;
