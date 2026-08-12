import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { bearer, login } from './helpers/login.js';
import {
  availableItems,
  cartLine,
  idempotencyKey,
  openSession,
  placeOrder,
  transition,
} from './helpers/ordering.js';

const app = createApp();

const SLUG = 'deccan-dum';
const OTHER_SLUG = 'bay-leaf-bistro';
const TAX_RATE_BPS = 500;

let owner;
let sessionId;
let items;

function expectedSubtotal(item, quantity, modifiers) {
  const delta = modifiers.reduce((sum, modifier) => sum + modifier.priceDeltaPaise, 0);
  return quantity * (item.pricePaise + delta);
}

beforeAll(async () => {
  owner = await login(app, SLUG, 'owner');
  sessionId = (await openSession(app, owner)).id;
  items = await availableItems(app, SLUG);
}, 30_000);

describe('order pricing', () => {
  it('prices every line from the database', async () => {
    const item = items.find((candidate) => candidate.modifierGroups.length === 0) ?? items[0];
    const line = cartLine(item, { quantity: 2 });

    const response = await placeOrder(app, sessionId, [line]);

    expect(response.status).toBe(201);

    const chosen = item.modifierGroups
      .filter((group) => group.minSelect > 0)
      .map((group) => group.modifiers[0]);
    const subtotal = expectedSubtotal(item, 2, chosen);

    expect(response.body.items[0].unitPricePaise).toBe(item.pricePaise);
    expect(response.body.subtotalPaise).toBe(subtotal);
    expect(response.body.taxRateBps).toBe(TAX_RATE_BPS);
    expect(response.body.taxPaise).toBe(Math.round((subtotal * TAX_RATE_BPS) / 10_000));
    expect(response.body.totalPaise).toBe(response.body.subtotalPaise + response.body.taxPaise);
  });

  it('applies a negative modifier delta as a reduction', async () => {
    const item = items.find((candidate) =>
      candidate.modifierGroups.some((group) => group.name === 'Portion'),
    );

    const portion = item.modifierGroups.find((group) => group.name === 'Portion');
    const half = portion.modifiers.find((modifier) => modifier.priceDeltaPaise < 0);
    const others = item.modifierGroups
      .filter((group) => group.minSelect > 0 && group.name !== 'Portion')
      .map((group) => group.modifiers[0]);

    const response = await placeOrder(app, sessionId, [
      { menuItemId: item.id, quantity: 1, modifierIds: [half.id, ...others.map((m) => m.id)] },
    ]);

    expect(response.status).toBe(201);
    expect(response.body.subtotalPaise).toBe(expectedSubtotal(item, 1, [half, ...others]));
    expect(response.body.subtotalPaise).toBeLessThan(item.pricePaise);
  });

  it('rejects a request that carries its own prices', async () => {
    const item = items[0];

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/orders`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        items: [{ ...cartLine(item), pricePaise: 1 }],
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('PRICE_NOT_ACCEPTED');
  });

  it('rejects a tampered total at the top level too', async () => {
    const response = await request(app)
      .post(`/api/sessions/${sessionId}/orders`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ items: [cartLine(items[0])], totalPaise: 0 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('PRICE_NOT_ACCEPTED');
  });

  it('keeps the name and price the guest actually ordered after a menu edit', async () => {
    const category = (await request(app).get('/api/staff/menu').set(bearer(owner))).body
      .categories[0];

    const created = await request(app).post('/api/staff/menu/items').set(bearer(owner)).send({
      categoryId: category.id,
      name: 'Snapshot Special',
      pricePaise: 40000,
      isVeg: true,
      prepMinutes: 12,
    });

    const ordered = await placeOrder(app, sessionId, [
      { menuItemId: created.body.id, quantity: 1, modifierIds: [] },
    ]);
    expect(ordered.status).toBe(201);

    await request(app)
      .patch(`/api/staff/menu/items/${created.body.id}`)
      .set(bearer(owner))
      .send({
        categoryId: category.id,
        name: 'Snapshot Special Renamed',
        pricePaise: 99000,
        isVeg: true,
        prepMinutes: 12,
      });

    const reread = await request(app).get(`/api/sessions/${sessionId}/orders`);
    const order = reread.body.data.find((candidate) => candidate.id === ordered.body.id);

    expect(order.items[0].itemName).toBe('Snapshot Special');
    expect(order.items[0].unitPricePaise).toBe(40000);
  });
});

describe('idempotency', () => {
  it('returns the original order when the same key is retried', async () => {
    const key = idempotencyKey('retry');
    const line = cartLine(items[0]);

    const first = await placeOrder(app, sessionId, [line], key);
    const second = await placeOrder(app, sessionId, [line], key);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
  });

  it('creates one order when the same key arrives twice at once', async () => {
    const key = idempotencyKey('race');
    const line = cartLine(items[0]);

    const [a, b] = await Promise.all([
      placeOrder(app, sessionId, [line], key),
      placeOrder(app, sessionId, [line], key),
    ]);

    expect(a.body.id).toBe(b.body.id);
    expect([a.status, b.status].filter((status) => status === 201)).toHaveLength(1);
  });

  it('creates separate orders for separate keys', async () => {
    const line = cartLine(items[0]);

    const first = await placeOrder(app, sessionId, [line]);
    const second = await placeOrder(app, sessionId, [line]);

    expect(first.body.id).not.toBe(second.body.id);
  });

  it('requires an Idempotency-Key header', async () => {
    const response = await request(app)
      .post(`/api/sessions/${sessionId}/orders`)
      .send({ items: [cartLine(items[0])] });

    expect(response.status).toBe(400);
    expect(response.body.error.details[0].field).toBe('headers.idempotency-key');
  });
});

describe('cart validation', () => {
  it('refuses an item that is not on this restaurant\'s menu', async () => {
    const foreign = (await availableItems(app, OTHER_SLUG))[0];

    const response = await placeOrder(app, sessionId, [
      { menuItemId: foreign.id, quantity: 1, modifierIds: [] },
    ]);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MENU_ITEM_NOT_FOUND');
  });

  it('refuses an item the kitchen has taken off', async () => {
    const item = items.find((candidate) => candidate.modifierGroups.length === 0) ?? items[1];

    await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: false });

    const response = await placeOrder(app, sessionId, [cartLine(item)]);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('MENU_ITEM_UNAVAILABLE');

    await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: true });
  });

  it('refuses a modifier that belongs to another item', async () => {
    const withGroups = items.find((candidate) => candidate.modifierGroups.length > 0);
    const plain = items.find((candidate) => candidate.modifierGroups.length === 0);

    if (!plain) return;

    const response = await placeOrder(app, sessionId, [
      {
        menuItemId: plain.id,
        quantity: 1,
        modifierIds: [withGroups.modifierGroups[0].modifiers[0].id],
      },
    ]);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('MODIFIER_NOT_ON_ITEM');
  });

  it('refuses more picks than a group allows', async () => {
    const item = items.find((candidate) =>
      candidate.modifierGroups.some((group) => group.maxSelect === 1 && group.modifiers.length > 1),
    );

    const group = item.modifierGroups.find(
      (candidate) => candidate.maxSelect === 1 && candidate.modifiers.length > 1,
    );
    const others = item.modifierGroups
      .filter((candidate) => candidate.minSelect > 0 && candidate.id !== group.id)
      .map((candidate) => candidate.modifiers[0].id);

    const response = await placeOrder(app, sessionId, [
      {
        menuItemId: item.id,
        quantity: 1,
        modifierIds: [group.modifiers[0].id, group.modifiers[1].id, ...others],
      },
    ]);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('MODIFIER_SELECTION_INVALID');
  });

  it('refuses an empty cart', async () => {
    const response = await placeOrder(app, sessionId, []);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('guest actions', () => {
  it('lets a guest cancel an order they have just placed', async () => {
    const placed = await placeOrder(app, sessionId, [cartLine(items[0])]);

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/orders/${placed.body.id}/cancel`)
      .send();

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('cancelled');
  });

  it('stops a guest cancelling once the kitchen has accepted', async () => {
    const placed = await placeOrder(app, sessionId, [cartLine(items[0])]);
    await transition(app, owner, placed.body.id, 'accepted');

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/orders/${placed.body.id}/cancel`)
      .send();

    expect(response.status).toBe(403);
  });

  it('will not let a guest touch an order on another session', async () => {
    const otherOwner = await login(app, OTHER_SLUG, 'owner');
    const otherSession = await openSession(app, otherOwner);
    const otherItems = await availableItems(app, OTHER_SLUG);
    const theirOrder = await placeOrder(app, otherSession.id, [cartLine(otherItems[0])]);

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/orders/${theirOrder.body.id}/cancel`)
      .send();

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ORDER_NOT_FOUND');
  });
});

describe('the bill', () => {
  it('itemises the session and splits the tax into CGST and SGST', async () => {
    const fresh = (await openSession(app, owner)).id;

    const first = await placeOrder(app, fresh, [cartLine(items[0], { quantity: 2 })]);
    const second = await placeOrder(app, fresh, [cartLine(items[1])]);
    const cancelled = await placeOrder(app, fresh, [cartLine(items[2])]);

    await request(app).post(`/api/sessions/${fresh}/orders/${cancelled.body.id}/cancel`).send();

    const bill = await request(app).get(`/api/sessions/${fresh}/bill`);

    expect(bill.status).toBe(200);
    expect(bill.body.orders).toHaveLength(2);

    const subtotal = first.body.subtotalPaise + second.body.subtotalPaise;
    expect(bill.body.subtotalPaise).toBe(subtotal);
    expect(bill.body.cgstPaise + bill.body.sgstPaise).toBe(bill.body.taxPaise);
    expect(bill.body.totalPaise).toBe(bill.body.subtotalPaise + bill.body.taxPaise);
  });
});

describe('the staff board', () => {
  it('groups open orders by table and reports today\'s numbers', async () => {
    const fresh = (await openSession(app, owner)).id;
    await placeOrder(app, fresh, [cartLine(items[0])]);

    const board = await request(app).get('/api/staff/orders').set(bearer(owner));

    expect(board.status).toBe(200);
    expect(board.body.tables.length).toBeGreaterThan(0);

    for (const table of board.body.tables) {
      expect(table.tableLabel).toBeTruthy();
      for (const order of table.orders) {
        expect(['placed', 'accepted', 'preparing', 'ready']).toContain(order.status);
      }
    }

    expect(typeof board.body.today.revenuePaise).toBe('number');
    expect(typeof board.body.today.orderCount).toBe('number');
  });

  it('never shows another restaurant\'s orders on the board', async () => {
    const otherOwner = await login(app, OTHER_SLUG, 'owner');

    const mine = await request(app).get('/api/staff/orders').set(bearer(owner));
    const theirs = await request(app).get('/api/staff/orders').set(bearer(otherOwner));

    const myOrderIds = new Set(mine.body.tables.flatMap((t) => t.orders.map((o) => o.id)));
    const theirOrderIds = theirs.body.tables.flatMap((t) => t.orders.map((o) => o.id));

    expect(theirOrderIds.some((id) => myOrderIds.has(id))).toBe(false);
  });
});
