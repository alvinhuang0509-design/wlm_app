function getClientIp(req) {
  const header = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (header) return header;
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  if (realIp) return realIp;
  return String(req.socket?.remoteAddress || req.ip || 'unknown');
}

function createRateLimiter({ windowMs, max, keyFn, message = 'Too many requests' }) {
  const buckets = new Map();
  let lastCleanupAt = 0;

  function cleanup(now) {
    if (now - lastCleanupAt < 60_000) return;
    lastCleanupAt = now;
    for (const [key, entry] of buckets.entries()) {
      if (!entry || now >= entry.resetAt) buckets.delete(key);
    }
  }

  return function rateLimit(req, res, next) {
    const now = Date.now();
    cleanup(now);

    const key = keyFn(req);
    if (!key) return next();

    const current = buckets.get(key);
    if (!current || now >= current.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    current.count += 1;
    if (current.count > max) {
      res.status(429).json({ error: message, retry_after_ms: Math.max(0, current.resetAt - now) });
      return;
    }
    next();
  };
}

function rateLimitByIpAndEmail({ windowMs, max, message }) {
  return createRateLimiter({
    windowMs,
    max,
    message,
    keyFn(req) {
      const ip = getClientIp(req);
      const email = String(req.body?.email || '').trim().toLowerCase();
      return `ip:${ip}|email:${email || '-'}`;
    },
  });
}

function rateLimitByIp({ windowMs, max, message }) {
  return createRateLimiter({
    windowMs,
    max,
    message,
    keyFn(req) {
      const ip = getClientIp(req);
      return `ip:${ip}`;
    },
  });
}

module.exports = { getClientIp, createRateLimiter, rateLimitByIp, rateLimitByIpAndEmail };

