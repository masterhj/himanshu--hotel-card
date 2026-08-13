import { runMigrations } from '../src/db/migrate.js';
import { seed } from '../src/db/seed/index.js';
import { closePool } from '../src/db/pool.js';
import { closeRedis } from '../src/lib/redis.js';

export async function setup() {
  await runMigrations();
  await seed();
  await Promise.all([closePool(), closeRedis()]);
}
