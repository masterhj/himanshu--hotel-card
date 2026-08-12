import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { login } from './helpers/login.js';
import { availableItems, cartLine, openSession, placeOrder, transition } from './helpers/ordering.js';

const app = createApp();

const SLUG = 'nizami-dastarkhwan';
const STATUSES = ['placed', 'accepted', 'preparing', 'ready', 'served', 'rejected', 'cancelled'];

const LEGAL_FOR_OWNER = {
  placed: ['accepted', 'rejected', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: [],
  rejected: [],
  cancelled: [],
};

let owner;
let sessionId;
let line;

async function orderInState(state) {
  const placed = await placeOrder(app, sessionId, [line]);
  expect(placed.status).toBe(201);
  const orderId = placed.body.id;

  const path = {
    placed: [],
    accepted: [['accepted']],
    preparing: [['accepted'], ['preparing']],
    ready: [['accepted'], ['preparing'], ['ready']],
    served: [['accepted'], ['preparing'], ['ready'], ['served']],
    rejected: [['rejected', 'Kitchen is closed']],
    cancelled: [['cancelled', 'Guest changed their mind']],
  }[state];

  for (const [to, reason] of path) {
    const response = await transition(app, owner, orderId, to, reason);
    expect(response.status).toBe(200);
  }

  return orderId;
}

beforeAll(async () => {
  owner = await login(app, SLUG, 'owner');
  const session = await openSession(app, owner);
  sessionId = session.id;

  const items = await availableItems(app, SLUG);
  line = cartLine(items[0]);
}, 30_000);

describe('order status machine', () => {
  it('drives an order through the whole happy path', async () => {
    const placed = await placeOrder(app, sessionId, [line]);
    expect(placed.body.status).toBe('placed');

    for (const to of ['accepted', 'preparing', 'ready', 'served']) {
      const response = await transition(app, owner, placed.body.id, to);
      expect(response.status).toBe(200);
      expect(response.body.status).toBe(to);
    }
  });

  it.each(STATUSES)('allows only the legal moves out of %s', async (from) => {
    const legal = LEGAL_FOR_OWNER[from];

    for (const to of STATUSES) {
      const orderId = await orderInState(from);
      const response = await transition(app, owner, orderId, to, 'Covered by the transition matrix');

      if (from === to) {
        expect(response.status).toBe(200);
        expect(response.body.status).toBe(from);
        continue;
      }

      if (legal.includes(to)) {
        expect(response.status).toBe(200);
        expect(response.body.status).toBe(to);
        continue;
      }

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('ORDER_TRANSITION_INVALID');
      expect(response.body.error.details).toEqual({ from, to, allowed: legal });
    }
  }, 60_000);

  it('treats a repeated transition as a no-op rather than an error', async () => {
    const orderId = await orderInState('placed');

    const first = await transition(app, owner, orderId, 'accepted');
    const second = await transition(app, owner, orderId, 'accepted');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.acceptedAt).toBe(first.body.acceptedAt);
  });

  it('does not write the timestamp twice when two devices accept at once', async () => {
    const orderId = await orderInState('placed');

    const [a, b] = await Promise.all([
      transition(app, owner, orderId, 'accepted'),
      transition(app, owner, orderId, 'accepted'),
    ]);

    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.acceptedAt).toBe(b.body.acceptedAt);
    expect(a.body.status).toBe('accepted');
  });

  it('requires a reason when staff reject or cancel', async () => {
    const rejecting = await transition(app, owner, await orderInState('placed'), 'rejected');
    expect(rejecting.status).toBe(400);
    expect(rejecting.body.error.code).toBe('REASON_REQUIRED');

    const cancelling = await transition(app, owner, await orderInState('accepted'), 'cancelled');
    expect(cancelling.status).toBe(400);
    expect(cancelling.body.error.code).toBe('REASON_REQUIRED');
  });

  it('records the reason it was given', async () => {
    const orderId = await orderInState('placed');
    const response = await transition(app, owner, orderId, 'rejected', 'Out of mutton');

    expect(response.body.status).toBe('rejected');
    expect(response.body.cancellationReason).toBe('Out of mutton');
    expect(response.body.cancelledAt).not.toBeNull();
  });
});

describe('role limits on transitions', () => {
  it('refuses a waiter the kitchen transitions and allows the handover', async () => {
    const waiter = await login(app, SLUG, 'waiter');
    const orderId = await orderInState('placed');

    const accepting = await transition(app, waiter, orderId, 'accepted');
    expect(accepting.status).toBe(403);
    expect(accepting.body.error.code).toBe('FORBIDDEN');

    const ready = await orderInState('ready');
    const serving = await transition(app, waiter, ready, 'served');
    expect(serving.status).toBe(200);
  });

  it('refuses the kitchen the front-of-house transition', async () => {
    const kitchen = await login(app, SLUG, 'kitchen');
    const orderId = await orderInState('ready');

    const response = await transition(app, kitchen, orderId, 'served');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});
