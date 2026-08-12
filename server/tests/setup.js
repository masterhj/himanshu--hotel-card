import { afterAll, beforeEach } from 'vitest';
import { closePool } from '../src/db/pool.js';
import { closeRedis, redis } from '../src/lib/redis.js';

beforeEach(async () => {
  const keys = await redis.keys('ratelimit:*');
  if (keys.length > 0) {
    await redis.del(keys);
  }
});

afterAll(async () => {
  await Promise.all([closePool(), closeRedis()]);
});
