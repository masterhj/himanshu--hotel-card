import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

async function loadMenu(slug = 'hyderabadi-handi') {
  const response = await request(app).get(`/api/restaurants/${slug}/menu`);
  expect(response.status).toBe(200);
  return response.body;
}

describe('GET /api/restaurants/:slug/menu', () => {
  it('returns categories in sort order, each holding its own items', async () => {
    const menu = await loadMenu();

    expect(menu.categories.length).toBeGreaterThan(0);

    const sortOrders = menu.categories.map((category) => category.sortOrder);
    expect(sortOrders).toEqual([...sortOrders].sort((a, b) => a - b));

    for (const category of menu.categories) {
      expect(category.name).toBeTruthy();
      expect(category.items.length).toBeGreaterThan(0);
    }
  });

  it('describes an item with prices in paise and no snake_case keys', async () => {
    const menu = await loadMenu();
    const [item] = menu.categories.flatMap((category) => category.items);

    expect(Object.keys(item).filter((key) => key.includes('_'))).toEqual([]);
    expect(Number.isInteger(item.pricePaise)).toBe(true);
    expect(item.pricePaise).toBeGreaterThan(0);
    expect(typeof item.isVeg).toBe('boolean');
    expect(typeof item.isAvailable).toBe('boolean');
    expect(item.spiceLevel).toBeGreaterThanOrEqual(0);
    expect(item.spiceLevel).toBeLessThanOrEqual(3);
    expect(item.prepMinutes).toBeGreaterThan(0);
  });

  it('tags items with allergens drawn from the fixed set', async () => {
    const menu = await loadMenu();
    const items = menu.categories.flatMap((category) => category.items);
    const tagged = items.filter((item) => item.allergens.length > 0);

    expect(tagged.length).toBeGreaterThan(0);

    const known = new Set([
      'gluten', 'dairy', 'nuts', 'peanuts', 'soy', 'egg', 'shellfish', 'fish', 'sesame',
    ]);
    for (const item of tagged) {
      for (const allergen of item.allergens) {
        expect(known.has(allergen.slug)).toBe(true);
      }
    }
  });

  it('attaches modifier groups with their modifiers and selection bounds', async () => {
    const menu = await loadMenu();
    const items = menu.categories.flatMap((category) => category.items);
    const withGroups = items.find((item) => item.modifierGroups.length > 0);

    expect(withGroups).toBeDefined();

    const portion = withGroups.modifierGroups.find((group) => group.name === 'Portion');
    expect(portion.minSelect).toBe(1);
    expect(portion.maxSelect).toBe(1);
    expect(portion.modifiers).toHaveLength(2);

    const half = portion.modifiers.find((modifier) => modifier.name === 'Half portion');
    expect(half.priceDeltaPaise).toBeLessThan(0);
  });

  it('keeps unavailable items on the menu and flags them', async () => {
    const menus = await Promise.all(
      ['hyderabadi-handi', 'kebab-kothi', 'bay-leaf-bistro', 'gully-chaat-co'].map((slug) =>
        loadMenu(slug),
      ),
    );

    const items = menus.flatMap((menu) =>
      menu.categories.flatMap((category) => category.items),
    );

    expect(items.some((item) => item.isAvailable === false)).toBe(true);
  });

  it('serves a pure vegetarian restaurant no non-vegetarian items', async () => {
    const menu = await loadMenu('udupi-morning');
    const items = menu.categories.flatMap((category) => category.items);

    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.isVeg)).toBe(true);
  });

  it('returns 404 for a restaurant that does not exist', async () => {
    const response = await request(app).get('/api/restaurants/no-such-restaurant/menu');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('RESTAURANT_NOT_FOUND');
  });
});
