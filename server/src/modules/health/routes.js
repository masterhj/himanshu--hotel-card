import { Router } from 'express';
import { pool } from '../../db/pool.js';
import { redis } from '../../lib/redis.js';
import { asyncHandler } from '../../lib/asyncHandler.js';

async function timed(check) {
  const startedAt = process.hrtime.bigint();
  try {
    await check();
    return { status: 'up', latencyMs: elapsedMs(startedAt) };
  } catch (err) {
    return { status: 'down', latencyMs: elapsedMs(startedAt), error: err.message };
  }
}

function elapsedMs(startedAt) {
  return Math.round(Number(process.hrtime.bigint() - startedAt) / 1e5) / 10;
}

export const healthRoutes = Router();

healthRoutes.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [db, cache] = await Promise.all([
      timed(() => pool.query('SELECT 1')),
      timed(() => redis.ping()),
    ]);

    const healthy = db.status === 'up' && cache.status === 'up';
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      uptimeSeconds: Math.round(process.uptime()),
      components: { database: db, redis: cache },
    });
  }),
);
