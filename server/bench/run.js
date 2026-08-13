import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import autocannon from 'autocannon';

const DURATION_SECONDS = 30;
const CONNECTIONS = 50;
const WARMUP_SECONDS = 3;

const BASE_URL = process.env.BENCH_URL ?? 'http://127.0.0.1:4000';
const SLUG = process.env.BENCH_SLUG ?? 'copper-pot-kitchen';
const PASSWORD = process.env.BENCH_PASSWORD ?? 'password123';

const resultsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');

function write(line) {
  process.stdout.write(`${line}\n`);
}

async function accessToken() {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      restaurantSlug: SLUG,
      email: `owner@${SLUG}.test`,
      password: PASSWORD,
    }),
  });

  if (!response.ok) {
    throw new Error(`Benchmark login failed with ${response.status}`);
  }

  return (await response.json()).accessToken;
}

function scenarios(token) {
  return [
    { name: 'discovery', path: '/api/restaurants?limit=12' },
    { name: 'discovery-search', path: '/api/restaurants?q=biryani&limit=12' },
    { name: 'restaurant-detail', path: `/api/restaurants/${SLUG}` },
    { name: 'menu', path: `/api/restaurants/${SLUG}/menu` },
    {
      name: 'staff-board',
      path: '/api/staff/orders',
      headers: { Authorization: `Bearer ${token}` },
    },
  ];
}

async function measure(scenario, duration) {
  return autocannon({
    url: `${BASE_URL}${scenario.path}`,
    connections: CONNECTIONS,
    duration,
    headers: scenario.headers ?? {},
    excludeErrorStats: false,
  });
}

function environment() {
  const cpus = os.cpus();

  return {
    node: process.version,
    platform: `${os.type()} ${os.release()} ${os.arch()}`,
    cpu: cpus[0]?.model ?? 'unknown',
    cores: cpus.length,
    memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    connections: CONNECTIONS,
    durationSeconds: DURATION_SECONDS,
  };
}

async function main() {
  const label = process.argv[2];
  if (!label) {
    write('Usage: node bench/run.js <label>');
    process.exit(1);
  }

  const token = await accessToken();
  const results = [];

  for (const scenario of scenarios(token)) {
    write(`warming up ${scenario.name}`);
    await measure(scenario, WARMUP_SECONDS);

    write(`measuring ${scenario.name} for ${DURATION_SECONDS}s at ${CONNECTIONS} connections`);
    const result = await measure(scenario, DURATION_SECONDS);

    results.push({
      name: scenario.name,
      path: scenario.path,
      requestsPerSecond: result.requests.average,
      latencyP50: result.latency.p50,
      latencyP95: result.latency.p97_5,
      latencyP99: result.latency.p99,
      latencyMax: result.latency.max,
      non2xx: result.non2xx,
      errors: result.errors,
      totalRequests: result.requests.total,
    });
  }

  const report = { label, recordedAt: new Date().toISOString(), environment: environment(), results };

  await fs.mkdir(resultsDir, { recursive: true });
  await fs.writeFile(path.join(resultsDir, `${label}.json`), `${JSON.stringify(report, null, 2)}\n`);

  write('');
  write(`${'scenario'.padEnd(20)}${'req/s'.padStart(10)}${'p50'.padStart(8)}${'p95'.padStart(8)}${'p99'.padStart(8)}${'non2xx'.padStart(9)}`);
  for (const result of results) {
    write(
      result.name.padEnd(20) +
        result.requestsPerSecond.toFixed(0).padStart(10) +
        `${result.latencyP50}ms`.padStart(8) +
        `${result.latencyP95}ms`.padStart(8) +
        `${result.latencyP99}ms`.padStart(8) +
        String(result.non2xx).padStart(9),
    );
  }
  write('');
  write(`written to bench/results/${label}.json`);
}

main().catch((err) => {
  process.stderr.write(`${err.stack}\n`);
  process.exit(1);
});
