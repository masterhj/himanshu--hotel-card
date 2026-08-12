import { afterAll } from 'vitest';
import { closePool } from '../src/db/pool.js';
import { closeRedis } from '../src/lib/redis.js';

afterAll(async () => {
  await Promise.all([closePool(), closeRedis()]);
});
