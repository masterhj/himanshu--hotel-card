import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { bearer, login } from './helpers/login.js';
import { availableItems, cartLine, openSession, placeOrder, transition } from './helpers/ordering.js';

const app = createApp();

const SLUG = 'malabar-coast';
const OTHER_SLUG = 'konkan-katta';

let owner;
let items;

beforeAll(async () => {
  owner = await login(app, SLUG, 'owner');
  items = await availableItems(app, SLUG);
}, 30_000);

describe('GET /api/tables/:qrToken', () => {
  it('resolves a QR token to its restaurant, table and open session', async () => {
    const session = await openSession(app, owner);

    const response = await request(app).get(`/api/tables/${session.qrToken}`);

    expect(response.status).toBe(200);
    expect(response.body.restaurant.slug).toBe(SLUG);
    expect(response.body.table.id).toBe(session.tableId);
    expect(response.body.session.id).toBe(session.id);
  });

  it('reports a table with no open session rather than inventing one', async () => {
    const tables = await request(app).get('/api/staff/tables').set(bearer(owner));
    const free = tables.body.data.find((table) => table.status === 'free');

    const response = await request(app).get(`/api/tables/${free.qrToken}`);

    expect(response.status).toBe(200);
    expect(response.body.session).toBeNull();
  });

  it('returns 404 for a token that matches no table', async () => {
    const response = await request(app).get('/api/tables/aaaaaaaaaaaaaaaaaaaaaa');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('TABLE_NOT_FOUND');
  });

  it('stops working once the token is rotated', async () => {
    const tables = await request(app).get('/api/staff/tables').set(bearer(owner));
    const table = tables.body.data.find((candidate) => candidate.status === 'free');

    const rotated = await request(app)
      .post(`/api/staff/tables/${table.id}/qr`)
      .set(bearer(owner));

    const stale = await request(app).get(`/api/tables/${table.qrToken}`);
    const fresh = await request(app).get(`/api/tables/${rotated.body.qrToken}`);

    expect(stale.status).toBe(404);
    expect(fresh.status).toBe(200);
  });
});

describe('opening a session', () => {
  it('marks the table occupied', async () => {
    const session = await openSession(app, owner);

    const tables = await request(app).get('/api/staff/tables').set(bearer(owner));
    const table = tables.body.data.find((candidate) => candidate.id === session.tableId);

    expect(table.status).toBe('occupied');
  });

  it('refuses a second open session on the same table', async () => {
    const session = await openSession(app, owner);

    const response = await request(app)
      .post('/api/staff/sessions')
      .set(bearer(owner))
      .send({ tableId: session.tableId });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_ALREADY_OPEN');
  });

  it('refuses a table belonging to another restaurant', async () => {
    const otherOwner = await login(app, OTHER_SLUG, 'owner');
    const theirTables = await request(app).get('/api/staff/tables').set(bearer(otherOwner));

    const response = await request(app)
      .post('/api/staff/sessions')
      .set(bearer(owner))
      .send({ tableId: theirTables.body.data[0].id });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('TABLE_NOT_FOUND');
  });

  it('refuses the kitchen role', async () => {
    const kitchen = await login(app, SLUG, 'kitchen');
    const tables = await request(app).get('/api/staff/tables').set(bearer(kitchen));

    const response = await request(app)
      .post('/api/staff/sessions')
      .set(bearer(kitchen))
      .send({ tableId: tables.body.data[0].id });

    expect(response.status).toBe(403);
  });
});

describe('closing a session', () => {
  it('refuses while an order is still in progress', async () => {
    const session = await openSession(app, owner);
    await placeOrder(app, session.id, [cartLine(items[0])]);

    const response = await request(app)
      .post(`/api/staff/sessions/${session.id}/close`)
      .set(bearer(owner));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_HAS_LIVE_ORDERS');
  });

  it('closes once every order has reached a terminal state, freeing the table', async () => {
    const session = await openSession(app, owner);
    const order = await placeOrder(app, session.id, [cartLine(items[0])]);

    for (const to of ['accepted', 'preparing', 'ready', 'served']) {
      await transition(app, owner, order.body.id, to);
    }

    const response = await request(app)
      .post(`/api/staff/sessions/${session.id}/close`)
      .set(bearer(owner));

    expect(response.status).toBe(200);
    expect(response.body.closedAt).not.toBeNull();

    const tables = await request(app).get('/api/staff/tables').set(bearer(owner));
    const table = tables.body.data.find((candidate) => candidate.id === session.tableId);
    expect(table.status).toBe('free');
  });

  it('lets the table be reopened after closing', async () => {
    const session = await openSession(app, owner);

    await request(app).post(`/api/staff/sessions/${session.id}/close`).set(bearer(owner));

    const reopened = await request(app)
      .post('/api/staff/sessions')
      .set(bearer(owner))
      .send({ tableId: session.tableId });

    expect(reopened.status).toBe(201);
  });

  it('refuses an order against a closed session', async () => {
    const session = await openSession(app, owner);
    await request(app).post(`/api/staff/sessions/${session.id}/close`).set(bearer(owner));

    const response = await placeOrder(app, session.id, [cartLine(items[0])]);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_CLOSED');
  });

  it('refuses to close another restaurant\'s session', async () => {
    const otherOwner = await login(app, OTHER_SLUG, 'owner');
    const theirSession = await openSession(app, otherOwner);

    const response = await request(app)
      .post(`/api/staff/sessions/${theirSession.id}/close`)
      .set(bearer(owner));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });

  it('refuses an order against a session that does not exist', async () => {
    const response = await placeOrder(app, 99_999_999, [cartLine(items[0])]);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });
});
