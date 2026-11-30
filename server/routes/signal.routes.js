import { Router } from 'express';
import axios from 'axios';
import { SIGNAL_UPSTREAM } from '../config/env.js';
import { toPath } from '../services/externalApi.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router);

/** The upstream error body arrives as bytes; forward it as JSON when it parses. */
const forwardError = (res, { status, data }) => {
  try {
    return res.status(status).json(JSON.parse(Buffer.from(data).toString('utf8')));
  } catch {
    return res.status(status).send(data);
  }
};

router.get('/data/signal/:date/:code/:channel', async (req, res) => {
  const { date, code, channel } = req.params;
  try {
    const response = await axios.get(`${SIGNAL_UPSTREAM.url}/${toPath(date, code, channel)}`, {
      responseType: 'arraybuffer',
      headers: { Authorization: `Bearer ${SIGNAL_UPSTREAM.token}`, Accept: '*/*' },
    });
    res.set('Content-Type', response.headers['content-type'] || 'image/png');
    res.send(response.data);
  } catch (err) {
    console.error('Error fetching signal image:', err.message);
    if (err.response) return forwardError(res, err.response);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
