import { redis } from './redis.js';
import { logger } from './logger.js';
import { env } from '../config/env.js';

export const MENU_TTL_SECONDS = 300;
export const RESTAURANT_TTL_SECONDS = 300;

export function menuKey(restaurantId) {
  return `menu:v1:${restaurantId}`;
}

export function restaurantKey(slug) {
  return `restaurant:v1:${slug}`;
}

export async function readThrough(key, ttlSeconds, load) {
  if (!env.CACHE_ENABLED) return load();

  try {
    const cached = await redis.get(key);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    logger.warn({ err, key }, 'cache read failed, falling back to the database');
  }

  const value = await load();

  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    logger.warn({ err, key }, 'cache write failed, serving the fresh value anyway');
  }

  return value;
}

export async function clearReadCaches() {
  const keys = [...(await redis.keys('menu:v1:*')), ...(await redis.keys('restaurant:v1:*'))];

  if (keys.length > 0) {
    await redis.del(keys);
  }

  return keys.length;
}

export async function invalidate(keys) {
  if (keys.length === 0) return;

  try {
    await redis.del(keys);
  } catch (err) {
    logger.error({ err, keys }, 'cache invalidation failed, entries will serve until they expire');
  }
}
