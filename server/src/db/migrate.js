import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

async function connect() {
  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    multipleStatements: true,
  });

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await connection.changeUser({ database: env.DB_NAME });
  return connection;
}

async function ensureLedger(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) NOT NULL,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (filename)
    ) ENGINE=InnoDB
  `);
}

function checksum(sql) {
  return crypto.createHash('sha256').update(sql).digest('hex');
}

export async function runMigrations() {
  const connection = await connect();
  try {
    await ensureLedger(connection);

    const [applied] = await connection.query('SELECT filename, checksum FROM schema_migrations');
    const appliedByName = new Map(applied.map((row) => [row.filename, row.checksum]));

    const files = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
    let appliedNow = 0;

    for (const filename of files) {
      const sql = await fs.readFile(path.join(migrationsDir, filename), 'utf8');
      const hash = checksum(sql);
      const previous = appliedByName.get(filename);

      if (previous) {
        if (previous !== hash) {
          throw new Error(
            `Migration ${filename} changed after being applied; add a new migration instead`,
          );
        }
        continue;
      }

      await connection.query(sql);
      await connection.query('INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)', [
        filename,
        hash,
      ]);
      logger.info({ filename }, 'migration applied');
      appliedNow += 1;
    }

    logger.info(
      { applied: appliedNow, total: files.length, database: env.DB_NAME },
      'migrations up to date',
    );
  } finally {
    await connection.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations().catch((err) => {
    logger.error({ err }, 'migration failed');
    process.exit(1);
  });
}
