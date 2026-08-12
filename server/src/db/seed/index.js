import bcrypt from 'bcrypt';
import { pool, closePool } from '../pool.js';
import { logger } from '../../lib/logger.js';
import { createRandom } from './random.js';
import { cities } from './cities.js';
import { cuisines, restaurants, pureVegRestaurants } from './restaurants.js';
import { allergens } from './dishes.js';
import { buildMenus, modifierGroups } from './menu.js';
import { buildStaffRows, buildTableRows, SEED_PASSWORD } from './staff.js';

const SEED = 20240915;
const BCRYPT_COST = 12;

const TABLES_IN_DELETE_ORDER = [
  'refresh_tokens',
  'staff_users',
  'dining_tables',
  'menu_item_modifier_groups',
  'modifiers',
  'modifier_groups',
  'menu_item_allergens',
  'menu_items',
  'categories',
  'allergens',
  'opening_hours',
  'restaurant_cuisines',
  'restaurants',
  'cuisines',
];

const HOURS_PATTERNS = [
  { name: 'all-day', ranges: [['11:00:00', '23:00:00']] },
  { name: 'split-service', ranges: [['07:30:00', '15:00:00'], ['19:00:00', '23:00:00']] },
  { name: 'evening-only', ranges: [['17:00:00', '23:30:00']] },
  { name: 'breakfast-lunch', ranges: [['06:30:00', '14:30:00']] },
  { name: 'late-night', ranges: [['19:00:00', '02:00:00']] },
];

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildSearchText(restaurant, cuisineNames, menu) {
  const itemNames = menu.categories.flatMap((category) =>
    category.items.filter((item) => item.isAvailable).map((item) => item.name),
  );

  return [restaurant.name, restaurant.description, ...cuisineNames, ...itemNames].join(' ');
}

function buildRestaurantRows(random, cuisineNameBySlug, menuBySlug) {
  const seenSlugs = new Set();

  return restaurants.map((restaurant) => {
    const city = cities[restaurant.city];
    const slug = slugify(restaurant.name);
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate restaurant slug in seed data: ${slug}`);
    }
    seenSlugs.add(slug);

    const cuisineNames = restaurant.cuisines.map((s) => cuisineNameBySlug.get(s));
    if (cuisineNames.some((name) => !name)) {
      throw new Error(`Unknown cuisine slug for ${restaurant.name}`);
    }

    const menu = menuBySlug.get(slug);

    return [
      restaurant.name,
      slug,
      restaurant.description,
      buildSearchText(restaurant, cuisineNames, menu),
      `${random.int(1, 240)} ${random.pick(city.streets)}`,
      restaurant.city,
      Number(random.jitter(city.lat, 0.045).toFixed(6)),
      Number(random.jitter(city.lng, 0.045).toFixed(6)),
      `+91 ${random.int(6, 9)}${String(random.int(0, 999999999)).padStart(9, '0')}`,
      'Asia/Kolkata',
      restaurant.priceBand,
      menu.isPureVeg ? 1 : 0,
      Number((3.4 + random.next() * 1.5).toFixed(2)),
      random.int(38, 940),
    ];
  });
}

function buildHoursRows(random, restaurantIdBySlug) {
  const rows = [];

  for (const restaurant of restaurants) {
    const restaurantId = restaurantIdBySlug.get(slugify(restaurant.name));
    const pattern = random.pick(HOURS_PATTERNS);
    const closedDay = random.next() < 0.25 ? random.int(0, 6) : null;

    for (let day = 0; day <= 6; day += 1) {
      if (day === closedDay) continue;
      for (const [opensAt, closesAt] of pattern.ranges) {
        rows.push([restaurantId, day, opensAt, closesAt]);
      }
    }
  }

  return rows;
}

async function truncateAll(connection) {
  await connection.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of TABLES_IN_DELETE_ORDER) {
    await connection.query(`TRUNCATE TABLE ${table}`);
  }
  await connection.query('SET FOREIGN_KEY_CHECKS = 1');
}

async function insertMenus(connection, menus, restaurantIdBySlug, allergenIdBySlug) {
  const categoryRows = menus.flatMap((menu) =>
    menu.categories.map((category) => [
      restaurantIdBySlug.get(menu.slug),
      category.name,
      category.sortOrder,
    ]),
  );
  await connection.query('INSERT INTO categories (restaurant_id, name, sort_order) VALUES ?', [
    categoryRows,
  ]);

  const [categoryRecords] = await connection.query('SELECT id, restaurant_id, name FROM categories');
  const categoryIdByKey = new Map(
    categoryRecords.map((row) => [`${row.restaurant_id}:${row.name}`, row.id]),
  );

  const itemRows = menus.flatMap((menu) => {
    const restaurantId = restaurantIdBySlug.get(menu.slug);
    return menu.categories.flatMap((category) =>
      category.items.map((item) => [
        categoryIdByKey.get(`${restaurantId}:${category.name}`),
        item.name,
        item.description,
        item.pricePaise,
        item.isVeg ? 1 : 0,
        item.spiceLevel,
        item.prepMinutes,
        item.isAvailable ? 1 : 0,
        item.sortOrder,
      ]),
    );
  });
  await connection.query(
    `INSERT INTO menu_items
       (category_id, name, description, price_paise, is_veg, spice_level, prep_minutes, is_available, sort_order)
     VALUES ?`,
    [itemRows],
  );

  const [itemRecords] = await connection.query('SELECT id, category_id, name FROM menu_items');
  const itemIdByKey = new Map(itemRecords.map((row) => [`${row.category_id}:${row.name}`, row.id]));

  const allergenRows = [];
  const groupLinkPlan = [];

  for (const menu of menus) {
    const restaurantId = restaurantIdBySlug.get(menu.slug);
    for (const category of menu.categories) {
      const categoryId = categoryIdByKey.get(`${restaurantId}:${category.name}`);
      for (const item of category.items) {
        const itemId = itemIdByKey.get(`${categoryId}:${item.name}`);
        for (const slug of item.allergens) {
          allergenRows.push([itemId, allergenIdBySlug.get(slug)]);
        }
        item.groups.forEach((groupName, index) => {
          groupLinkPlan.push({ restaurantId, itemId, groupName, sortOrder: index });
        });
      }
    }
  }

  if (allergenRows.length) {
    await connection.query('INSERT INTO menu_item_allergens (menu_item_id, allergen_id) VALUES ?', [
      allergenRows,
    ]);
  }

  const restaurantIds = [...restaurantIdBySlug.values()];
  const groupRows = restaurantIds.flatMap((restaurantId) =>
    modifierGroups.map((group) => [restaurantId, group.name, group.minSelect, group.maxSelect]),
  );
  await connection.query(
    'INSERT INTO modifier_groups (restaurant_id, name, min_select, max_select) VALUES ?',
    [groupRows],
  );

  const [groupRecords] = await connection.query(
    'SELECT id, restaurant_id, name FROM modifier_groups',
  );
  const groupIdByKey = new Map(
    groupRecords.map((row) => [`${row.restaurant_id}:${row.name}`, row.id]),
  );

  const modifierRows = groupRecords.flatMap((record) => {
    const template = modifierGroups.find((group) => group.name === record.name);
    return template.modifiers.map((modifier, index) => [
      record.id,
      modifier.name,
      modifier.priceDeltaPaise,
      index,
    ]);
  });
  await connection.query(
    'INSERT INTO modifiers (group_id, name, price_delta_paise, sort_order) VALUES ?',
    [modifierRows],
  );

  const linkRows = groupLinkPlan.map((link) => [
    link.itemId,
    groupIdByKey.get(`${link.restaurantId}:${link.groupName}`),
    link.sortOrder,
  ]);
  await connection.query(
    'INSERT INTO menu_item_modifier_groups (menu_item_id, group_id, sort_order) VALUES ?',
    [linkRows],
  );

  return { categories: categoryRows.length, items: itemRows.length, modifiers: modifierRows.length };
}

export async function seed() {
  const random = createRandom(SEED);
  const connection = await pool.getConnection();

  try {
    await truncateAll(connection);

    await connection.query('INSERT INTO cuisines (name, slug) VALUES ?', [
      cuisines.map((cuisine) => [cuisine.name, cuisine.slug]),
    ]);
    const [cuisineRows] = await connection.query('SELECT id, name, slug FROM cuisines');
    const cuisineIdBySlug = new Map(cuisineRows.map((row) => [row.slug, row.id]));
    const cuisineNameBySlug = new Map(cuisineRows.map((row) => [row.slug, row.name]));

    await connection.query('INSERT INTO allergens (name, slug) VALUES ?', [
      allergens.map((allergen) => [allergen.name, allergen.slug]),
    ]);
    const [allergenRows] = await connection.query('SELECT id, slug FROM allergens');
    const allergenIdBySlug = new Map(allergenRows.map((row) => [row.slug, row.id]));

    const menus = buildMenus(
      random,
      restaurants.map((restaurant) => ({
        slug: slugify(restaurant.name),
        cuisines: restaurant.cuisines,
        priceBand: restaurant.priceBand,
        pureVeg: pureVegRestaurants.has(restaurant.name),
      })),
    );
    const menuBySlug = new Map(menus.map((menu) => [menu.slug, menu]));

    await connection.query(
      `INSERT INTO restaurants
         (name, slug, description, search_text, address_line, city, lat, lng, phone,
          timezone, price_band, is_pure_veg, rating_avg, rating_count)
       VALUES ?`,
      [buildRestaurantRows(random, cuisineNameBySlug, menuBySlug)],
    );
    const [restaurantRows] = await connection.query('SELECT id, slug FROM restaurants');
    const restaurantIdBySlug = new Map(restaurantRows.map((row) => [row.slug, row.id]));

    const cuisineLinks = restaurants.flatMap((restaurant) =>
      restaurant.cuisines.map((cuisineSlug) => [
        restaurantIdBySlug.get(slugify(restaurant.name)),
        cuisineIdBySlug.get(cuisineSlug),
      ]),
    );
    await connection.query('INSERT INTO restaurant_cuisines (restaurant_id, cuisine_id) VALUES ?', [
      cuisineLinks,
    ]);

    const hoursRows = buildHoursRows(random, restaurantIdBySlug);
    await connection.query(
      'INSERT INTO opening_hours (restaurant_id, day_of_week, opens_at, closes_at) VALUES ?',
      [hoursRows],
    );

    const menuCounts = await insertMenus(
      connection,
      menus,
      restaurantIdBySlug,
      allergenIdBySlug,
    );

    const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_COST);
    const staffRows = buildStaffRows(random, restaurantIdBySlug, passwordHash);
    await connection.query(
      'INSERT INTO staff_users (restaurant_id, name, email, password_hash, role) VALUES ?',
      [staffRows],
    );

    const tableRows = buildTableRows(random, restaurantIdBySlug);
    await connection.query(
      'INSERT INTO dining_tables (restaurant_id, label, seats, qr_token) VALUES ?',
      [tableRows],
    );

    logger.info(
      {
        cuisines: cuisines.length,
        allergens: allergens.length,
        restaurants: restaurants.length,
        pureVeg: menus.filter((menu) => menu.isPureVeg).length,
        cuisineLinks: cuisineLinks.length,
        openingHours: hoursRows.length,
        ...menuCounts,
        staffUsers: staffRows.length,
        diningTables: tableRows.length,
      },
      'seed complete',
    );
  } finally {
    connection.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed()
    .then(closePool)
    .catch(async (err) => {
      logger.error({ err }, 'seed failed');
      await closePool();
      process.exit(1);
    });
}
