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

describe('discovery filters', () => {
  it('finds restaurants by a dish name that appears only on the menu', async () => {
    const response = await request(app).get('/api/restaurants').query({ q: 'biryani', limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);
    expect(response.body.data.length).toBeLessThan(60);
    expect(response.body.data.map((r) => r.slug)).toContain('hyderabadi-handi');
  });

  it('returns nothing for a term that matches no restaurant', async () => {
    const response = await request(app).get('/api/restaurants').query({ q: 'zzzznotadish' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.nextCursor).toBeNull();
  });

  it('restricts results to a single cuisine', async () => {
    const response = await request(app)
      .get('/api/restaurants')
      .query({ cuisine: 'bengali', limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);
    for (const restaurant of response.body.data) {
      expect(restaurant.cuisines.map((c) => c.slug)).toContain('bengali');
    }
  });

  it('returns only pure vegetarian restaurants when veg is on', async () => {
    const response = await request(app).get('/api/restaurants').query({ veg: 'true', limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);
    for (const restaurant of response.body.data) {
      expect(restaurant.isPureVeg).toBe(true);
    }
  });

  it('restricts results to the requested price bands', async () => {
    const response = await request(app)
      .get('/api/restaurants')
      .query({ priceBand: '1,2', limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);
    for (const restaurant of response.body.data) {
      expect([1, 2]).toContain(restaurant.priceBand);
    }
  });

  it('rejects a price band outside the allowed range', async () => {
    const response = await request(app).get('/api/restaurants').query({ priceBand: '9' });

    expect(response.status).toBe(400);
    expect(response.body.error.details[0].field).toBe('query.priceBand');
  });

  it('combines filters rather than replacing them', async () => {
    const response = await request(app)
      .get('/api/restaurants')
      .query({ cuisine: 'south-indian', veg: 'true', limit: 50 });

    for (const restaurant of response.body.data) {
      expect(restaurant.isPureVeg).toBe(true);
      expect(restaurant.cuisines.map((c) => c.slug)).toContain('south-indian');
    }
  });
});

describe('GET /api/restaurants/:slug', () => {
  it('returns one restaurant with hours and a live open state', async () => {
    const response = await request(app).get('/api/restaurants/hyderabadi-handi');

    expect(response.status).toBe(200);
    expect(response.body.slug).toBe('hyderabadi-handi');
    expect(response.body.cuisines.length).toBeGreaterThan(0);
    expect(response.body.openingHours.length).toBeGreaterThan(0);
    expect(typeof response.body.isOpenNow).toBe('boolean');

    const [slot] = response.body.openingHours;
    expect(slot.dayOfWeek).toBeGreaterThanOrEqual(0);
    expect(slot.dayOfWeek).toBeLessThanOrEqual(6);
    expect(slot.opensAt).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it('returns 404 for a slug that does not exist', async () => {
    const response = await request(app).get('/api/restaurants/no-such-restaurant');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('RESTAURANT_NOT_FOUND');
  });

  it('rejects a slug that is not slug-shaped', async () => {
    const response = await request(app).get('/api/restaurants/Not%20A%20Slug');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/cuisines', () => {
  it('lists every cuisine with a count of active restaurants', async () => {
    const response = await request(app).get('/api/cuisines');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(20);

    const biryani = response.body.data.find((cuisine) => cuisine.slug === 'biryani');
    expect(biryani.name).toBe('Biryani');
    expect(biryani.restaurantCount).toBeGreaterThan(0);
  });
});
