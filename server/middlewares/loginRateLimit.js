// Slows down password guessing. Only failed logins are counted.
//
// The counters are kept in memory: a restart clears them, and several server processes would each
// count on their own.
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { LOGIN_LIMIT } from '../config/env.js';
import { sendFailure } from '../utils/response.js';
import { normalizeText } from '../utils/text.js';

const account = (req) => {
  const { identifier } = req.body ?? {};
  return typeof identifier === 'string' ? normalizeText(identifier.slice(0, 200)) : '';
};

const limit = (attempts, keyGenerator) =>
  rateLimit({
    windowMs: LOGIN_LIMIT.windowMinutes * 60 * 1000,
    limit: attempts,
    keyGenerator,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => sendFailure(res, 429, 'Too many failed login attempts. Try again later.'),
  });

export const loginRateLimit = [
  // One address guessing the password of one account.
  limit(LOGIN_LIMIT.perAccountAndAddress, (req) => `${ipKeyGenerator(req.ip)} ${account(req)}`),
  // One address trying many accounts.
  limit(LOGIN_LIMIT.perAddress, (req) => ipKeyGenerator(req.ip)),
  // Many addresses guessing the password of one account.
  limit(LOGIN_LIMIT.perAccount, account),
];
