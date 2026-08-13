import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { bearer, login } from './helpers/login.js';
import { redis } from '../src/lib/redis.js';
import { menuKey, restaurantKey } from '../src/lib/cache.js';

const app = createApp();

const SLUG = 'zaffran-zameen';

let owner;
let restaurantId;

beforeAll(async () => {
  owner = await login(app, SLUG, 'owner');
  restaurantId = owner.user.restaurantId;
}, 30_000);

async function firstItem() {
  const response = await request(app).get('/api/staff/menu').set(bearer(owner));
  return response.body.categories.flatMap((category) => category.items)[0];
}

describe('menu cache', () => {
  it('populates the cache on the first guest read', async () => {
    await redis.del(menuKey(restaurantId));
    expect(await redis.exists(menuKey(restaurantId))).toBe(0);

    const first = await request(app).get(`/api/restaurants/${SLUG}/menu`);
    expect(first.status).toBe(200);

    expect(await redis.exists(menuKey(restaurantId))).toBe(1);

    const second = await request(app).get(`/api/restaurants/${SLUG}/menu`);
    expect(second.body).toEqual(first.body);
  });

  it('serves the new price immediately after a menu write', async () => {
    const item = await firstItem();

    await request(app).get(`/api/restaurants/${SLUG}/menu`);
    expect(await redis.exists(menuKey(restaurantId))).toBe(1);

    const newPrice = item.pricePaise + 1500;
    const updated = await request(app)
      .patch(`/api/staff/menu/items/${item.id}`)
      .set(bearer(owner))
      .send({
        categoryId: item.categoryId,
        name: item.name,
        description: item.description,
        pricePaise: newPrice,
        isVeg: item.isVeg,
        spiceLevel: item.spiceLevel,
        prepMinutes: item.prepMinutes,
        isAvailable: item.isAvailable,
        sortOrder: item.sortOrder,
        allergens: [],
      });
    expect(updated.status).toBe(200);

    expect(await redis.exists(menuKey(restaurantId))).toBe(0);

    const reread = await request(app).get(`/api/restaurants/${SLUG}/menu`);
    const served = reread.body.categories
      .flatMap((category) => category.items)
      .find((candidate) => candidate.id === item.id);

    expect(served.pricePaise).toBe(newPrice);
  });

  it('serves the new availability immediately after the kitchen 86s an item', async () => {
    const item = await firstItem();

    await request(app).get(`/api/restaurants/${SLUG}/menu`);

    await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: false });

    const reread = await request(app).get(`/api/restaurants/${SLUG}/menu`);
    const served = reread.body.categories
      .flatMap((category) => category.items)
      .find((candidate) => candidate.id === item.id);

    expect(served.isAvailable).toBe(false);

    await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: true });
  });

  it('does not serve staff a cached menu', async () => {
    const item = await firstItem();

    await request(app).get(`/api/restaurants/${SLUG}/menu`);
    await redis.set(menuKey(restaurantId), JSON.stringify({ categories: [] }), 'EX', 60);

    const staffMenu = await request(app).get('/api/staff/menu').set(bearer(owner));
    const guestMenu = await request(app).get(`/api/restaurants/${SLUG}/menu`);

    expect(staffMenu.body.categories.length).toBeGreaterThan(0);
    expect(guestMenu.body.categories).toEqual([]);

    await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: true });
  });
});

describe('restaurant detail cache', () => {
  it('caches the record but still answers open or closed live', async () => {
    await redis.del(restaurantKey(SLUG));

    const first = await request(app).get(`/api/restaurants/${SLUG}`);
    expect(first.status).toBe(200);
    expect(await redis.exists(restaurantKey(SLUG))).toBe(1);

    const cached = JSON.parse(await redis.get(restaurantKey(SLUG)));
    expect(cached.isOpenNow).toBeUndefined();
    expect(cached.openingHours.length).toBeGreaterThan(0);

    const second = await request(app).get(`/api/restaurants/${SLUG}`);
    expect(typeof second.body.isOpenNow).toBe('boolean');
  });

  it('drops the cached record when a review moves the rating', async () => {
    await request(app).get(`/api/restaurants/${SLUG}`);
    expect(await redis.exists(restaurantKey(SLUG))).toBe(1);

    const tables = await request(app).get('/api/staff/tables').set(bearer(owner));
    const free = tables.body.data.find((table) => table.status === 'free');
    const session = await request(app)
      .post('/api/staff/sessions')
      .set(bearer(owner))
      .send({ tableId: free.id });

    await request(app)
      .post(`/api/sessions/${session.body.id}/review`)
      .send({ rating: 5, body: 'Cache invalidation should follow this review.' });

    expect(await redis.exists(restaurantKey(SLUG))).toBe(0);
  });

  it('never caches a miss', async () => {
    const response = await request(app).get('/api/restaurants/no-such-restaurant');

    expect(response.status).toBe(404);
    expect(await redis.exists(restaurantKey('no-such-restaurant'))).toBe(0);
  });
});

describe('response headers', () => {
  it('marks the guest menu cacheable and gives it an entity tag', async () => {
    const response = await request(app).get(`/api/restaurants/${SLUG}/menu`);

    expect(response.headers['cache-control']).toBe('public, max-age=30');
    expect(response.headers.etag).toBeTruthy();
  });

  it('answers a matching entity tag with 304 and no body', async () => {
    const first = await request(app).get(`/api/restaurants/${SLUG}/menu`);

    const second = await request(app)
      .get(`/api/restaurants/${SLUG}/menu`)
      .set('If-None-Match', first.headers.etag);

    expect(second.status).toBe(304);
    expect(second.text).toBeFalsy();
  });

  it('compresses a large menu when the client accepts it', async () => {
    const response = await request(app)
      .get(`/api/restaurants/${SLUG}/menu`)
      .set('Accept-Encoding', 'gzip');

    expect(response.headers['content-encoding']).toBe('gzip');
  });
});
