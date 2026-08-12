import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { closeRealtime, initRealtime } from '../src/realtime/socket.js';
import { ORDER_PLACED, ORDER_UPDATED } from '../src/realtime/events.js';
import { login } from './helpers/login.js';
import { availableItems, cartLine, openSession, placeOrder, transition } from './helpers/ordering.js';

const SLUG = 'gonguraa';
const SILENCE_MS = 700;

let server;
let baseUrl;
let owner;
let items;
const sockets = [];

function waitForEvent(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ${event} arrived in ${timeoutMs}ms`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function expectSilence(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, SILENCE_MS);
    socket.once(event, () => {
      clearTimeout(timer);
      reject(new Error(`${event} reached a socket that should not have received it`));
    });
  });
}

async function open(auth, { expectJoin = true } = {}) {
  const socket = connect(baseUrl, { auth, transports: ['websocket'], autoConnect: false });
  sockets.push(socket);

  const connected = waitForEvent(socket, 'connect');
  const joined = expectJoin ? waitForEvent(socket, 'joined') : Promise.resolve();

  socket.connect();
  await connected;
  await joined;

  return socket;
}

beforeAll(async () => {
  server = createServer(createApp());
  initRealtime(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  owner = await login(baseUrl, SLUG, 'owner');
  items = await availableItems(baseUrl, SLUG);
}, 30_000);

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
  await closeRealtime();
  await new Promise((resolve) => server.close(resolve));
});

describe('realtime delivery', () => {
  it('tells the staff board when a guest places an order', async () => {
    const staff = await open({ token: owner.accessToken });

    const session = await openSession(baseUrl, owner);
    const incoming = waitForEvent(staff, ORDER_PLACED);
    const placed = await placeOrder(baseUrl, session.id, [cartLine(items[0])]);

    const payload = await incoming;

    expect(placed.status).toBe(201);
    expect(payload.id).toBe(placed.body.id);
    expect(payload.status).toBe('placed');
    expect(payload.tableLabel).toBeTruthy();
  });

  it('tells the guest when the kitchen moves their order on', async () => {
    const session = await openSession(baseUrl, owner);
    const guest = await open({ sessionId: session.id });

    const placed = await placeOrder(baseUrl, session.id, [cartLine(items[0])]);

    const incoming = waitForEvent(guest, ORDER_UPDATED);
    await transition(baseUrl, owner, placed.body.id, 'accepted');
    const payload = await incoming;

    expect(payload.id).toBe(placed.body.id);
    expect(payload.status).toBe('accepted');
  });

  it('never delivers one table\'s order to another table', async () => {
    const mine = await openSession(baseUrl, owner);
    const theirs = await openSession(baseUrl, owner);

    const eavesdropper = await open({ sessionId: theirs.id });

    const silence = expectSilence(eavesdropper, ORDER_PLACED);
    await placeOrder(baseUrl, mine.id, [cartLine(items[0])]);

    await expect(silence).resolves.toBeUndefined();
  });

  it('joins an unauthenticated socket to nothing', async () => {
    const anonymous = await open({ token: 'not-a-real-token' }, { expectJoin: false });

    const silence = expectSilence(anonymous, ORDER_PLACED);
    const session = await openSession(baseUrl, owner);
    await placeOrder(baseUrl, session.id, [cartLine(items[0])]);

    await expect(silence).resolves.toBeUndefined();
  });
});
