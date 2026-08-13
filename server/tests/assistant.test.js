import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { login } from './helpers/login.js';
import { openSession } from './helpers/ordering.js';
import { buildProposal, compactMenu, searchMenu } from '../src/modules/assistant/menuTools.js';

const app = createApp();

const SLUG = 'nalli-nihari-house';

let sessionId;
let menu;

beforeAll(async () => {
  const owner = await login(app, SLUG, 'owner');
  sessionId = (await openSession(app, owner)).id;
  menu = (await request(app).get(`/api/restaurants/${SLUG}/menu`)).body;
}, 30_000);

describe('menu context', () => {
  it('lists every available dish with the fields the model needs', () => {
    const text = compactMenu(menu);
    const lines = text.split('\n');
    const available = menu.categories
      .flatMap((category) => category.items)
      .filter((item) => item.isAvailable);

    expect(lines).toHaveLength(available.length);
    expect(lines[0]).toMatch(/^#\d+ \| /);
    expect(text).toContain('paise');
  });

  it('leaves unavailable dishes out entirely', () => {
    const unavailable = menu.categories
      .flatMap((category) => category.items)
      .filter((item) => !item.isAvailable);

    const text = compactMenu(menu);
    for (const item of unavailable) {
      expect(text).not.toContain(`#${item.id} | `);
    }
  });
});

describe('search_menu', () => {
  it('matches on dish name', () => {
    const target = menu.categories.flatMap((category) => category.items).find((item) => item.isAvailable);
    const results = searchMenu(menu, { query: target.name.split(' ')[0] });

    expect(results.length).toBeGreaterThan(0);
    expect(results.map((result) => result.menuItemId)).toContain(target.id);
  });

  it('honours a vegetarian filter', () => {
    const results = searchMenu(menu, { query: '', vegOnly: true });

    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.isVeg)).toBe(true);
  });

  it('honours a spice ceiling', () => {
    const results = searchMenu(menu, { query: '', maxSpiceLevel: 1 });

    expect(results.every((result) => result.spiceLevel <= 1)).toBe(true);
  });

  it('excludes dishes carrying an allergen the guest named', () => {
    const results = searchMenu(menu, { query: '', excludeAllergens: ['dairy'] });

    expect(results.every((result) => !result.allergens.includes('dairy'))).toBe(true);
  });

  it('never returns an unavailable dish', () => {
    const results = searchMenu(menu, { query: '' });
    const unavailableIds = new Set(
      menu.categories
        .flatMap((category) => category.items)
        .filter((item) => !item.isAvailable)
        .map((item) => item.id),
    );

    expect(results.some((result) => unavailableIds.has(result.menuItemId))).toBe(false);
  });
});

describe('add_to_cart proposals', () => {
  function itemWithRequiredGroup() {
    return menu.categories
      .flatMap((category) => category.items)
      .find((item) => item.isAvailable && item.modifierGroups.some((group) => group.minSelect > 0));
  }

  it('prices a proposal from the menu, not from the model', () => {
    const item = itemWithRequiredGroup();
    const required = item.modifierGroups.filter((group) => group.minSelect > 0);
    const modifierIds = required.map((group) => group.modifiers[0].id);

    const { proposal } = buildProposal(menu, { menuItemId: item.id, quantity: 2, modifierIds });

    const delta = required.reduce((sum, group) => sum + group.modifiers[0].priceDeltaPaise, 0);
    expect(proposal.unitPricePaise).toBe(item.pricePaise + delta);
    expect(proposal.totalPaise).toBe((item.pricePaise + delta) * 2);
    expect(proposal.name).toBe(item.name);
  });

  it('refuses a dish that is not on this menu', () => {
    const { error } = buildProposal(menu, { menuItemId: 99_999_999, quantity: 1, modifierIds: [] });

    expect(error).toContain('no dish');
  });

  it('refuses a modifier the dish does not offer', () => {
    const item = itemWithRequiredGroup();
    const { error } = buildProposal(menu, {
      menuItemId: item.id,
      quantity: 1,
      modifierIds: [99_999_999],
    });

    expect(error).toContain('not offered');
  });

  it('refuses a proposal that skips a required choice', () => {
    const item = itemWithRequiredGroup();
    const { error } = buildProposal(menu, { menuItemId: item.id, quantity: 1, modifierIds: [] });

    expect(error).toContain('needs between');
  });

  it('refuses a dish the kitchen has taken off', () => {
    const off = menu.categories
      .flatMap((category) => category.items)
      .find((item) => !item.isAvailable);

    if (!off) return;

    const { error } = buildProposal(menu, { menuItemId: off.id, quantity: 1, modifierIds: [] });
    expect(error).toContain('not available');
  });
});

describe('the assistant endpoint without an API key', () => {
  it('reports that it is unavailable rather than pretending', async () => {
    const response = await request(app).get(`/api/sessions/${sessionId}/assistant`);

    expect(response.status).toBe(200);
    expect(response.body.available).toBe(false);
    expect(response.body.data).toEqual([]);
  });

  it('returns 503 for a question', async () => {
    const response = await request(app)
      .post(`/api/sessions/${sessionId}/assistant`)
      .send({ message: 'What is good here?' });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('ASSISTANT_UNAVAILABLE');
  });

  it('validates the question before anything else', async () => {
    const response = await request(app)
      .post(`/api/sessions/${sessionId}/assistant`)
      .send({ message: '' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rate limits a session to twenty questions an hour', async () => {
    let lastStatus = 0;

    for (let i = 0; i < 21; i += 1) {
      lastStatus = (
        await request(app)
          .post(`/api/sessions/${sessionId}/assistant`)
          .send({ message: 'Something to eat?' })
      ).status;
    }

    expect(lastStatus).toBe(429);
  });

  it('reports an unknown session', async () => {
    const response = await request(app).get('/api/sessions/99999999/assistant');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });
});
