const { createApiError } = require('../../middlewares/error-handler');

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_REQUESTS = 10;

function createLoginRateLimiter({ maxRequests = DEFAULT_MAX_REQUESTS, windowMs = DEFAULT_WINDOW_MS, now = Date.now } = {}) {
  const buckets = new Map();

  return function limitLoginAttemptsByIp(req, res, next) {
    const timestamp = now();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    let bucket = buckets.get(ip);
    if (!bucket || timestamp - bucket.startedAt >= windowMs) {
      bucket = { startedAt: timestamp, count: 0 };
      buckets.set(ip, bucket);
    }
    bucket.count += 1;

    if (buckets.size > 10000) {
      for (const [key, value] of buckets) {
        if (timestamp - value.startedAt >= windowMs) buckets.delete(key);
      }
    }

    if (bucket.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.startedAt + windowMs - timestamp) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      return next(createApiError(429, 'LOGIN_RATE_LIMITED', 'Quá nhiều lần đăng nhập. Vui lòng thử lại sau.'));
    }
    return next();
  };
}

const limitLoginAttemptsByIp = createLoginRateLimiter();
limitLoginAttemptsByIp.createLoginRateLimiter = createLoginRateLimiter;

module.exports = limitLoginAttemptsByIp;
