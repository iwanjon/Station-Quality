// Route parameters that end up in an upstream URL must be plain values: a decoded "/", "..", "?"
// or "#" would change which upstream resource is requested with our API token.
import { ISO_DATE_PATTERN } from '../utils/dates.js';
import { sendFailure } from '../utils/response.js';

// Station codes, station ids and channel names.
const CODE_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;

const PARAM_PATTERNS = {
  date: ISO_DATE_PATTERN,
  date_str: ISO_DATE_PATTERN,
  code: CODE_PATTERN,
  channel: CODE_PATTERN,
  stationCode: CODE_PATTERN,
  stationId: CODE_PATTERN,
  sta_code: CODE_PATTERN,
};

/** Makes `router` answer 400 for any of the parameters above that does not match its pattern. */
export function validateUpstreamParams(router) {
  for (const [name, pattern] of Object.entries(PARAM_PATTERNS)) {
    router.param(name, (req, res, next, value) => {
      if (pattern.test(value)) return next();
      sendFailure(res, 400, `Invalid ${name}`, { error: `Invalid ${name}` });
    });
  }
}
