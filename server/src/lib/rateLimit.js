import { redis } from './redis.js';
import { AppError } from './AppError.js';

export function rateLimit({ name, limit, windowSeconds, identify }) {
  return async (req, res, next) => {
    try {
      const bucket = `ratelimit:${name}:${identify(req)}`;
      const used = await redis.incr(bucket);

      if (used === 1) {
        await redis.expire(bucket, windowSeconds);
      }

      const remaining = Math.max(0, limit - used);
      res.set('RateLimit-Limit', String(limit));
      res.set('RateLimit-Remaining', String(remaining));

      if (used > limit) {
        const retryAfter = await redis.ttl(bucket);
        res.set('Retry-After', String(Math.max(1, retryAfter)));
        throw new AppError(429, 'RATE_LIMITED', 'Too many requests, try again shortly');
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
