import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /health', () => {
  it('reports every dependency it checked', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.components.database.status).toBe('up');
    expect(response.body.components.redis.status).toBe('up');
    expect(typeof response.body.uptimeSeconds).toBe('number');
  });
});

describe('request identity', () => {
  it('echoes a caller-supplied request id', async () => {
    const response = await request(app).get('/health').set('X-Request-Id', 'trace-abc-123');

    expect(response.headers['x-request-id']).toBe('trace-abc-123');
  });

  it('generates a request id when the caller omits one', async () => {
    const response = await request(app).get('/health');

    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('unmatched routes', () => {
  it('returns a structured 404', async () => {
    const response = await request(app).get('/api/nope');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
