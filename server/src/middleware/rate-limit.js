import { createHmac } from 'node:crypto';
import { env } from '../config/env.js';
import { RateLimitCounter } from './rate-limit.model.js';

// IP addresses are personal data, so only a keyed hash is stored.
function hashIp(ip) {
  return createHmac('sha256', env.codeHmacSecret).update(`ip:${ip ?? 'unknown'}`).digest('hex');
}

async function countRequest(key, expireAt) {
  for (let tries = 0; tries < 3; tries += 1) {
    try {
      const doc = await RateLimitCounter.findOneAndUpdate(
        { key },
        { $inc: { count: 1 }, $setOnInsert: { expireAt } },
        { upsert: true, returnDocument: 'after' }
      );
      return doc.count;
    } catch (error) {
      if (error?.code !== 11000) throw error;
      // Two first requests created the record at the same moment. Try again.
    }
  }
  throw new Error('Rate limit counter is busy.');
}

// A fixed window: at most "max" requests per address per window.
// "clock" exists so tests can move time forward.
export function rateLimit({ action, windowSeconds, max, clock = () => Date.now() }) {
  return async function rateLimitMiddleware(req, res, next) {
    try {
      const now = clock();
      const windowMs = windowSeconds * 1000;
      const bucket = Math.floor(now / windowMs);
      const resetAt = (bucket + 1) * windowMs;
      const key = `${action}:${hashIp(req.ip)}:${bucket}`;

      const count = await countRequest(key, new Date(resetAt + windowMs));
      if (count <= max) return next();

      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again later.',
          retryAfterSeconds,
        },
      });
    } catch (error) {
      return next(error);
    }
  };
}