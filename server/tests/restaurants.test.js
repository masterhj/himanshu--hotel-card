import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /api/restaurants', () => {
  it('returns seeded restaurants with their cuisines attached', async () => {
    const response = await request(app).get('/api/restaurants');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(20);

    const [first] = response.body.data;
    expect(first.name).toBeTruthy();
    expect(first.slug).toMatch(/^[a-z0-9-]+$/);
    expect(first.cuisines.length).toBeGreaterThan(0);
    expect(first.priceBand).toBeGreaterThanOrEqual(1);
    expect(first.priceBand).toBeLessThanOrEqual(4);
  });

  it('exposes only camelCase keys', async () => {
    const response = await request(app).get('/api/restaurants').query({ limit: 1 });
    const keys = Object.keys(response.body.data[0]);

    expect(keys.filter((key) => key.includes('_'))).toEqual([]);
    expect(keys).toContain('addressLine');
    expect(keys).toContain('ratingAvg');
  });

  it('orders by rating descending', async () => {
    const response = await request(app).get('/api/restaurants').query({ limit: 50 });
    const ratings = response.body.data.map((r) => r.ratingAvg);

    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
  });

  it('pages through the full set without repeating or dropping a restaurant', async () => {
    const seen = [];
    let cursor;

    do {
      const response = await request(app)
        .get('/api/restaurants')
        .query({ limit: 7, ...(cursor && { cursor }) });

      expect(response.status).toBe(200);
      seen.push(...response.body.data.map((r) => r.id));
      cursor = response.body.nextCursor;
    } while (cursor);

    expect(seen).toHaveLength(60);
    expect(new Set(seen).size).toBe(60);
  });

  it('rejects a limit above the maximum', async () => {
    const response = await request(app).get('/api/restaurants').query({ limit: 500 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details[0].field).toBe('query.limit');
  });

  it('rejects a malformed cursor', async () => {
    const response = await request(app).get('/api/restaurants').query({ cursor: 'not-a-cursor' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_CURSOR');
  });
});
