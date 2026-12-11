const { createApiError } = require('../../middlewares/error-handler');

function createWarrantyRateLimiter({ maxRequests = 20, windowMs = 15 * 60 * 1000, maxBuckets = 10000, now = Date.now } = {}) {
  const buckets = new Map();
  return function limitWarrantyLookups(req, res, next) {
    const timestamp = now();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    let bucket = buckets.get(ip);
    if (!bucket || timestamp - bucket.startedAt >= windowMs) {
      bucket = { startedAt: timestamp, count: 0 };
    }
    // Keep the map bounded and move active clients to the end before evicting the least recently seen key.
    buckets.delete(ip);
    buckets.set(ip, bucket);
    while (buckets.size > maxBuckets) buckets.delete(buckets.keys().next().value);
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.startedAt + windowMs - timestamp) / 1000))));
      return next(createApiError(429, 'WARRANTY_LOOKUP_RATE_LIMITED', 'Quá nhiều lượt tra cứu. Vui lòng thử lại sau.'));
    }
    return next();
  };
}

module.exports = { createWarrantyRateLimiter };
