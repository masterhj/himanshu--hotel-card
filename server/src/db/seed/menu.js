import { dishesByCuisine, sharedDishes, categoryOrder } from './dishes.js';

const TARGET_ITEMS = 40;
const UNAVAILABLE_RATE = 0.06;
const PRICE_ROUNDING_PAISE = 500;

const BAND_MULTIPLIER = { 1: 0.72, 2: 1, 3: 1.45, 4: 2.2 };

export const modifierGroups = [
  {
    name: 'Portion',
    minSelect: 1,
    maxSelect: 1,
    modifiers: [
      { name: 'Full portion', priceDeltaPaise: 0 },
      { name: 'Half portion', priceDeltaPaise: -6000 },
    ],
  },
  {
    name: 'Spice level',
    minSelect: 1,
    maxSelect: 1,
    modifiers: [
      { name: 'Mild', priceDeltaPaise: 0 },
      { name: 'Medium', priceDeltaPaise: 0 },
      { name: 'Extra spicy', priceDeltaPaise: 0 },
    ],
  },
  {
    name: 'Add-ons',
    minSelect: 0,
    maxSelect: 3,
    modifiers: [
      { name: 'Extra cheese', priceDeltaPaise: 4000 },
      { name: 'Extra butter', priceDeltaPaise: 2000 },
      { name: 'Extra gravy', priceDeltaPaise: 3000 },
    ],
  },
];

const GROUPS_BY_CATEGORY = {
  Mains: ['Portion', 'Spice level'],
  'Rice and Biryani': ['Portion', 'Spice level'],
  Starters: ['Portion', 'Add-ons'],
  Breads: ['Add-ons'],
};

const HALF_PORTION_MIN_BASE = 15000;

function groupsFor(dish) {
  const names = GROUPS_BY_CATEGORY[dish.category] ?? [];

  return names.filter((name) => {
    if (name === 'Spice level') return dish.spice > 0;
    if (name === 'Portion') return dish.base >= HALF_PORTION_MIN_BASE;
    return true;
  });
}

function priceFor(random, dish, priceBand) {
  const scaled = dish.base * BAND_MULTIPLIER[priceBand] * (0.94 + random.next() * 0.12);
  return Math.max(PRICE_ROUNDING_PAISE, Math.round(scaled / PRICE_ROUNDING_PAISE) * PRICE_ROUNDING_PAISE);
}

function shuffle(random, items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = random.int(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function poolFor(restaurant) {
  const byName = new Map();

  for (const dish of [...restaurant.cuisines.flatMap((slug) => dishesByCuisine[slug] ?? []), ...sharedDishes]) {
    if (!byName.has(dish.name)) {
      byName.set(dish.name, dish);
    }
  }

  const pool = [...byName.values()];
  return restaurant.pureVeg ? pool.filter((dish) => dish.veg) : pool;
}

function selectDishes(random, restaurant) {
  const buckets = new Map();

  for (const dish of poolFor(restaurant)) {
    if (!buckets.has(dish.category)) {
      buckets.set(dish.category, []);
    }
    buckets.get(dish.category).push(dish);
  }

  const queues = categoryOrder
    .filter((category) => buckets.has(category))
    .map((category) => shuffle(random, buckets.get(category)));

  const selected = [];
  let exhausted = false;

  while (selected.length < TARGET_ITEMS && !exhausted) {
    exhausted = true;
    for (const queue of queues) {
      if (queue.length === 0 || selected.length >= TARGET_ITEMS) continue;
      selected.push(queue.shift());
      exhausted = false;
    }
  }

  return selected;
}

export function buildMenus(random, restaurants) {
  return restaurants.map((restaurant) => {
    const selected = selectDishes(random, restaurant);
    const byCategory = new Map();

    for (const dish of selected) {
      if (!byCategory.has(dish.category)) {
        byCategory.set(dish.category, []);
      }

      byCategory.get(dish.category).push({
        name: dish.name,
        description: dish.description,
        pricePaise: priceFor(random, dish, restaurant.priceBand),
        isVeg: dish.veg,
        spiceLevel: dish.spice,
        prepMinutes: dish.prep,
        isAvailable: random.next() >= UNAVAILABLE_RATE,
        allergens: dish.allergens,
        groups: groupsFor(dish),
      });
    }

    const categories = categoryOrder
      .filter((category) => byCategory.has(category))
      .map((category, index) => ({
        name: category,
        sortOrder: index,
        items: byCategory.get(category).map((item, itemIndex) => ({ ...item, sortOrder: itemIndex })),
      }));

    return {
      slug: restaurant.slug,
      isPureVeg: categories.every((category) => category.items.every((item) => item.isVeg)),
      categories,
    };
  });
}
