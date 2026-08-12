import request from 'supertest';
import { bearer } from './login.js';

let keyCounter = 0;

export function idempotencyKey(prefix = 'test') {
  keyCounter += 1;
  return `${prefix}-${Date.now()}-${keyCounter}`;
}

export async function openSession(app, session) {
  const tables = await request(app).get('/api/staff/tables').set(bearer(session));
  const free = tables.body.data.find((table) => table.status === 'free');

  const opened = await request(app)
    .post('/api/staff/sessions')
    .set(bearer(session))
    .send({ tableId: free.id });

  if (opened.status !== 201) {
    throw new Error(`Could not open a session: ${opened.status} ${JSON.stringify(opened.body)}`);
  }

  return { id: opened.body.id, tableId: free.id, qrToken: free.qrToken };
}

export async function availableItems(app, slug) {
  const menu = await request(app).get(`/api/restaurants/${slug}/menu`);

  return menu.body.categories
    .flatMap((category) => category.items)
    .filter((item) => item.isAvailable);
}

export function cartLine(item, overrides = {}) {
  return {
    menuItemId: item.id,
    quantity: 1,
    modifierIds: item.modifierGroups
      .filter((group) => group.minSelect > 0)
      .map((group) => group.modifiers[0].id),
    ...overrides,
  };
}

export function placeOrder(app, sessionId, items, key = idempotencyKey()) {
  return request(app)
    .post(`/api/sessions/${sessionId}/orders`)
    .set('Idempotency-Key', key)
    .send({ items });
}

export function transition(app, session, orderId, to, reason) {
  return request(app)
    .post(`/api/staff/orders/${orderId}/transition`)
    .set(bearer(session))
    .send({ to, ...(reason && { reason }) });
}
