// A stand-in for the QC API, the SLMON feed and history_app, so tests need no network.
import http from 'http';

export const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001',
  'hex'
);

const record = (date) => ({ timestamp: `${date}T00:00:00`, SHZ: '90', SHN: '100', SHE: '0' });

const feature = (sta, latency1) => ({
  properties: {
    sta, ipaddr: '10.0.0.1', net: 'IA', time: '2026-01-02T03:04:05Z',
    latency1, latency2: '1.5h', latency3: '7', latency4: '0.3m', latency5: null, latency6: 'NA',
    ch1: 'SHZ', ch2: 'SHN', ch3: 'SHE', ch4: '', ch5: '', ch6: '',
    location: 'test', provin: 'test', uptbmkg: 'test',
  },
  geometry: { coordinates: [100.5, -2.5] },
});

export const SLMON_FEED = { type: 'FeatureCollection', features: [feature('AAI', '5s'), feature('AAFM', '2d')] };

/**
 * Starts the fake on a free port. `requests` records what the app asked for.
 * Set `override` to `(req, url) => [status, body] | undefined` to change an answer in one test;
 * an override returning 'hang' never answers.
 */
export async function startUpstream() {
  const fake = { requests: [], override: null, delay: 0 }; // `delay`: milliseconds before every answer

  const answer = (req, url) => {
    const path = url.pathname;
    if (path === '/slmon') return [200, SLMON_FEED];
    if (path.startsWith('/history/')) return [204];
    if (path.startsWith('/stasiun_metadata/')) return [200, Buffer.from(`<seiscomp>${path}</seiscomp>`), 'application/xml'];
    if (path === '/api/qc/data/availability/') {
      const date = url.searchParams.get('start_date');
      return [200, {
        data: { AAI: [record(date)], ZZUNKNOWN: [record(date)] },
        meta: { stationCount: 2, totalRecords: 2 },
      }];
    }
    if (path.startsWith('/api/qc/data/availability/')) return [200, { data: [record('2026-01-01')] }];
    if (/\/(psd|signal)\//.test(path) || path.startsWith('/signal/')) return [200, PNG, 'image/png'];
    if (path.startsWith('/api/qc/data/summary/')) return [200, [{ code: 'AAI', result: 'Baik' }]];
    if (path.startsWith('/api/qc/data/detail/')) return [200, [{ channel: 'SHZ' }]];
    if (path.startsWith('/api/qc/site/detail/')) return [200, [{ code: 'AAI', site_quality: 'Baik' }]];
    if (path.startsWith('/api/metadata/latency/')) return [200, { latency: 1 }];
    return [404, { error: 'unknown upstream path' }];
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://upstream');
    fake.requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
    const reply = fake.override?.(req, url) ?? answer(req, url);
    if (reply === 'hang') return;
    const [status, body, type = 'application/json'] = reply;
    const respond = () => {
      res.writeHead(status, { 'content-type': type });
      res.end(body === undefined ? '' : Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    if (fake.delay) setTimeout(respond, fake.delay);
    else respond();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  fake.url = `http://127.0.0.1:${server.address().port}`;
  fake.close = () => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });
  Object.assign(process.env, {
    API_BASE_URL: `${fake.url}/api`,
    SLMON_URL: `${fake.url}/slmon`,
    SIGNAL_UPSTREAM_URL: `${fake.url}/signal`,
    HISTORY_APP: `${fake.url}/`,
    HISTORY_APP_STATION_HISTORY_PATH: 'history',
    LATENCY_SOURCE_URL: `${fake.url}/slmon`,
  });
  return fake;
}
