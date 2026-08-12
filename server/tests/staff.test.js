import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { bearer, login } from './helpers/login.js';

const app = createApp();

const HOST = 'kebab-kothi';
const OTHER = 'bay-leaf-bistro';

let owner;
let waiter;
let kitchen;
let otherOwner;

beforeAll(async () => {
  [owner, waiter, kitchen, otherOwner] = await Promise.all([
    login(app, HOST, 'owner'),
    login(app, HOST, 'waiter'),
    login(app, HOST, 'kitchen'),
    login(app, OTHER, 'owner'),
  ]);
});

async function firstItem(session) {
  const response = await request(app).get('/api/staff/menu').set(bearer(session));
  return response.body.categories.flatMap((category) => category.items)[0];
}

async function firstCategory(session) {
  const response = await request(app).get('/api/staff/menu').set(bearer(session));
  return response.body.categories[0];
}

function toItemBody(item, overrides = {}) {
  return {
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    pricePaise: item.pricePaise,
    imageKey: item.imageKey,
    isVeg: item.isVeg,
    spiceLevel: item.spiceLevel,
    prepMinutes: item.prepMinutes,
    isAvailable: item.isAvailable,
    sortOrder: item.sortOrder,
    allergens: item.allergens.map((allergen) => allergen.slug),
    ...overrides,
  };
}

describe('role enforcement', () => {
  it('lets an owner create a category', async () => {
    const response = await request(app)
      .post('/api/staff/menu/categories')
      .set(bearer(owner))
      .send({ name: `Specials ${Date.now()}`, sortOrder: 9 });

    expect(response.status).toBe(201);
    expect(response.body.id).toBeGreaterThan(0);
  });

  it('refuses a waiter every menu write endpoint', async () => {
    const item = await firstItem(waiter);
    const category = await firstCategory(waiter);

    const attempts = await Promise.all([
      request(app).post('/api/staff/menu/categories').set(bearer(waiter)).send({ name: 'Nope' }),
      request(app).patch(`/api/staff/menu/categories/${category.id}`).set(bearer(waiter)).send({ name: 'Nope' }),
      request(app).delete(`/api/staff/menu/categories/${category.id}`).set(bearer(waiter)),
      request(app).post('/api/staff/menu/items').set(bearer(waiter)).send({
        categoryId: category.id, name: 'Nope', pricePaise: 100, isVeg: true, prepMinutes: 5,
      }),
      request(app).delete(`/api/staff/menu/items/${item.id}`).set(bearer(waiter)),
      request(app).patch(`/api/staff/menu/items/${item.id}/availability`).set(bearer(waiter)).send({ isAvailable: false }),
      request(app).post('/api/staff/menu/modifier-groups').set(bearer(waiter)).send({ name: 'Nope' }),
      request(app).post('/api/staff/tables').set(bearer(waiter)).send({ label: 'T99', seats: 2 }),
    ]);

    for (const response of attempts) {
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('lets the kitchen take an item off the menu but not rewrite it', async () => {
    const item = await firstItem(kitchen);

    const off = await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(kitchen))
      .send({ isAvailable: false });

    expect(off.status).toBe(200);
    expect(off.body.isAvailable).toBe(false);

    const rename = await request(app)
      .patch(`/api/staff/menu/items/${item.id}`)
      .set(bearer(kitchen))
      .send({ ...item, name: 'Renamed by kitchen' });

    expect(rename.status).toBe(403);

    const back = await request(app)
      .patch(`/api/staff/menu/items/${item.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: true });

    expect(back.body.isAvailable).toBe(true);
  });

  it('lets every role read the menu and the tables', async () => {
    for (const session of [owner, waiter, kitchen]) {
      const menu = await request(app).get('/api/staff/menu').set(bearer(session));
      const tables = await request(app).get('/api/staff/tables').set(bearer(session));

      expect(menu.status).toBe(200);
      expect(tables.status).toBe(200);
    }
  });
});

describe('cross-tenant isolation', () => {
  it('never shows one restaurant another restaurant\'s menu', async () => {
    const mine = await request(app).get('/api/staff/menu').set(bearer(owner));
    const theirs = await request(app).get('/api/staff/menu').set(bearer(otherOwner));

    const myIds = new Set(mine.body.categories.map((category) => category.id));
    const theirIds = theirs.body.categories.map((category) => category.id);

    expect(theirIds.length).toBeGreaterThan(0);
    expect(theirIds.some((id) => myIds.has(id))).toBe(false);
  });

  it('refuses reads and writes against another restaurant\'s menu item', async () => {
    const theirItem = await firstItem(otherOwner);

    const update = await request(app)
      .patch(`/api/staff/menu/items/${theirItem.id}`)
      .set(bearer(owner))
      .send(toItemBody(theirItem, { name: 'Taken over' }));

    const availability = await request(app)
      .patch(`/api/staff/menu/items/${theirItem.id}/availability`)
      .set(bearer(owner))
      .send({ isAvailable: false });

    const removal = await request(app)
      .delete(`/api/staff/menu/items/${theirItem.id}`)
      .set(bearer(owner));

    for (const response of [update, availability, removal]) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('MENU_ITEM_NOT_FOUND');
    }
  });

  it('refuses writes against another restaurant\'s category', async () => {
    const theirCategory = await firstCategory(otherOwner);

    const update = await request(app)
      .patch(`/api/staff/menu/categories/${theirCategory.id}`)
      .set(bearer(owner))
      .send({ name: 'Taken over' });

    const removal = await request(app)
      .delete(`/api/staff/menu/categories/${theirCategory.id}`)
      .set(bearer(owner));

    for (const response of [update, removal]) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
  });

  it('refuses to hang a new item off another restaurant\'s category', async () => {
    const theirCategory = await firstCategory(otherOwner);

    const response = await request(app).post('/api/staff/menu/items').set(bearer(owner)).send({
      categoryId: theirCategory.id,
      name: 'Smuggled in',
      pricePaise: 12000,
      isVeg: true,
      prepMinutes: 10,
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('refuses reads and writes against another restaurant\'s tables', async () => {
    const theirTables = await request(app).get('/api/staff/tables').set(bearer(otherOwner));
    const theirTable = theirTables.body.data[0];

    const mine = await request(app).get('/api/staff/tables').set(bearer(owner));
    expect(mine.body.data.map((table) => table.id)).not.toContain(theirTable.id);

    const update = await request(app)
      .patch(`/api/staff/tables/${theirTable.id}`)
      .set(bearer(owner))
      .send({ label: 'Stolen', seats: 4 });

    const rotate = await request(app)
      .post(`/api/staff/tables/${theirTable.id}/qr`)
      .set(bearer(owner));

    const removal = await request(app)
      .delete(`/api/staff/tables/${theirTable.id}`)
      .set(bearer(owner));

    for (const response of [update, rotate, removal]) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('TABLE_NOT_FOUND');
    }
  });
});

describe('menu management', () => {
  it('creates, updates and soft deletes an item, keeping it off the guest menu', async () => {
    const category = await firstCategory(owner);

    const created = await request(app).post('/api/staff/menu/items').set(bearer(owner)).send({
      categoryId: category.id,
      name: 'Test Kebab Platter',
      description: 'Added by the staff menu test.',
      pricePaise: 45000,
      isVeg: false,
      spiceLevel: 2,
      prepMinutes: 25,
      allergens: ['dairy', 'nuts'],
    });

    expect(created.status).toBe(201);
    expect(created.body.pricePaise).toBe(45000);

    const renamed = await request(app)
      .patch(`/api/staff/menu/items/${created.body.id}`)
      .set(bearer(owner))
      .send({ ...created.body, name: 'Test Kebab Platter Large', pricePaise: 52000, allergens: ['dairy'] });

    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Test Kebab Platter Large');
    expect(renamed.body.pricePaise).toBe(52000);

    const removal = await request(app)
      .delete(`/api/staff/menu/items/${created.body.id}`)
      .set(bearer(owner));
    expect(removal.status).toBe(204);

    const guestMenu = await request(app).get(`/api/restaurants/${HOST}/menu`);
    const guestItemIds = guestMenu.body.categories.flatMap((c) => c.items).map((item) => item.id);
    expect(guestItemIds).not.toContain(created.body.id);
  });

  it('rejects an unknown allergen slug', async () => {
    const category = await firstCategory(owner);

    const response = await request(app).post('/api/staff/menu/items').set(bearer(owner)).send({
      categoryId: category.id,
      name: 'Bad allergen item',
      pricePaise: 10000,
      isVeg: true,
      prepMinutes: 10,
      allergens: ['unobtanium'],
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('UNKNOWN_ALLERGEN');
  });

  it('rebuilds the search index when an item is renamed', async () => {
    const category = await firstCategory(owner);
    const marker = `Zanzibarian Special ${Date.now()}`;

    const created = await request(app).post('/api/staff/menu/items').set(bearer(owner)).send({
      categoryId: category.id,
      name: marker,
      pricePaise: 30000,
      isVeg: true,
      prepMinutes: 15,
    });

    const found = await request(app).get('/api/restaurants').query({ q: 'Zanzibarian', limit: 50 });
    expect(found.body.data.map((r) => r.slug)).toContain(HOST);

    await request(app).delete(`/api/staff/menu/items/${created.body.id}`).set(bearer(owner));

    const gone = await request(app).get('/api/restaurants').query({ q: 'Zanzibarian', limit: 50 });
    expect(gone.body.data.map((r) => r.slug)).not.toContain(HOST);
  });

  it('manages a modifier group with its modifiers', async () => {
    const created = await request(app)
      .post('/api/staff/menu/modifier-groups')
      .set(bearer(owner))
      .send({
        name: `Sides ${Date.now()}`,
        minSelect: 0,
        maxSelect: 2,
        modifiers: [
          { name: 'Extra raita', priceDeltaPaise: 3000 },
          { name: 'Skip the onion', priceDeltaPaise: 0 },
        ],
      });

    expect(created.status).toBe(201);

    const listed = await request(app).get('/api/staff/menu/modifier-groups').set(bearer(owner));
    const group = listed.body.data.find((candidate) => candidate.id === created.body.id);
    expect(group.modifiers).toHaveLength(2);

    const removal = await request(app)
      .delete(`/api/staff/menu/modifier-groups/${created.body.id}`)
      .set(bearer(owner));
    expect(removal.status).toBe(204);
  });

  it('rejects a modifier group whose maximum is below its minimum', async () => {
    const response = await request(app)
      .post('/api/staff/menu/modifier-groups')
      .set(bearer(owner))
      .send({ name: 'Impossible', minSelect: 3, maxSelect: 1 });

    expect(response.status).toBe(400);
    expect(response.body.error.details[0].field).toBe('body.maxSelect');
  });
});

describe('table management', () => {
  it('creates a table with a unique QR token and rotates it on demand', async () => {
    const label = `T${Date.now()}`.slice(-6);

    const created = await request(app)
      .post('/api/staff/tables')
      .set(bearer(owner))
      .send({ label, seats: 4 });

    expect(created.status).toBe(201);
    expect(created.body.qrToken).toHaveLength(22);
    expect(created.body.status).toBe('free');

    const rotated = await request(app)
      .post(`/api/staff/tables/${created.body.id}/qr`)
      .set(bearer(owner));

    expect(rotated.status).toBe(200);
    expect(rotated.body.qrToken).not.toBe(created.body.qrToken);

    await request(app).delete(`/api/staff/tables/${created.body.id}`).set(bearer(owner));
  });

  it('refuses a duplicate table label within one restaurant', async () => {
    const tables = await request(app).get('/api/staff/tables').set(bearer(owner));
    const existing = tables.body.data[0];

    const response = await request(app)
      .post('/api/staff/tables')
      .set(bearer(owner))
      .send({ label: existing.label, seats: 2 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('TABLE_LABEL_EXISTS');
  });
});

describe('POST /api/staff/uploads', () => {
  it('reports that object storage is not configured', async () => {
    const response = await request(app).post('/api/staff/uploads').set(bearer(owner)).send({
      purpose: 'menu-item',
      contentType: 'image/png',
      contentLength: 2048,
    });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('UPLOADS_NOT_CONFIGURED');
  });

  it('refuses a waiter', async () => {
    const response = await request(app).post('/api/staff/uploads').set(bearer(waiter)).send({
      purpose: 'menu-item',
      contentType: 'image/png',
      contentLength: 2048,
    });

    expect(response.status).toBe(403);
  });
});
