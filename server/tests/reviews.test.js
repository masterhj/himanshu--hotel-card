import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { login } from './helpers/login.js';
import { openSession } from './helpers/ordering.js';

const app = createApp();

const SLUG = 'sultans-sigri';

let owner;

beforeAll(async () => {
  owner = await login(app, SLUG, 'owner');
}, 30_000);

describe('GET /api/restaurants/:slug/reviews', () => {
  it('lists reviews newest first with a cursor', async () => {
    const response = await request(app).get(`/api/restaurants/${SLUG}/reviews`).query({ limit: 5 });

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);

    const ids = response.body.data.map((review) => review.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));

    for (const review of response.body.data) {
      expect(review.rating).toBeGreaterThanOrEqual(1);
      expect(review.rating).toBeLessThanOrEqual(5);
      expect(review.body.length).toBeGreaterThan(0);
    }
  });

  it('pages backwards through the cursor without repeating', async () => {
    const first = await request(app).get(`/api/restaurants/${SLUG}/reviews`).query({ limit: 3 });
    const second = await request(app)
      .get(`/api/restaurants/${SLUG}/reviews`)
      .query({ limit: 3, before: first.body.nextCursor });

    const firstIds = first.body.data.map((review) => review.id);
    const secondIds = second.body.data.map((review) => review.id);

    expect(secondIds.some((id) => firstIds.includes(id))).toBe(false);
  });

  it('returns 404 for an unknown restaurant', async () => {
    const response = await request(app).get('/api/restaurants/no-such-place/reviews');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('RESTAURANT_NOT_FOUND');
  });
});

describe('POST /api/sessions/:sessionId/review', () => {
  it('records a review once and moves the restaurant rating', async () => {
    const before = await request(app).get(`/api/restaurants/${SLUG}`);
    const session = await openSession(app, owner);

    const created = await request(app)
      .post(`/api/sessions/${session.id}/review`)
      .send({ rating: 5, body: 'The sigri kebabs were worth the wait.' });

    expect(created.status).toBe(201);

    const after = await request(app).get(`/api/restaurants/${SLUG}`);
    expect(after.body.ratingCount).toBe(before.body.ratingCount + 1);

    const repeat = await request(app)
      .post(`/api/sessions/${session.id}/review`)
      .send({ rating: 1, body: 'Trying to review the same meal twice.' });

    expect(repeat.status).toBe(409);
    expect(repeat.body.error.code).toBe('REVIEW_EXISTS');
  });

  it('reports whether a session has already been reviewed', async () => {
    const session = await openSession(app, owner);

    const before = await request(app).get(`/api/sessions/${session.id}/review`);
    expect(before.body).toBeNull();

    await request(app)
      .post(`/api/sessions/${session.id}/review`)
      .send({ rating: 4, body: 'Good food, slow service on a Friday.' });

    const after = await request(app).get(`/api/sessions/${session.id}/review`);
    expect(after.body.rating).toBe(4);
  });

  it('rejects a rating outside one to five', async () => {
    const session = await openSession(app, owner);

    const response = await request(app)
      .post(`/api/sessions/${session.id}/review`)
      .send({ rating: 9, body: 'Off the scale.' });

    expect(response.status).toBe(400);
    expect(response.body.error.details[0].field).toBe('body.rating');
  });

  it('rejects a review for a session that does not exist', async () => {
    const response = await request(app)
      .post('/api/sessions/99999999/review')
      .send({ rating: 4, body: 'Nowhere to attach this.' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });
});
