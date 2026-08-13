import bcrypt from 'bcrypt';
import { pool, closePool } from '../pool.js';
import { logger } from '../../lib/logger.js';
import { createRandom } from './random.js';
import { cities } from './cities.js';
import { cuisines, restaurants, pureVegRestaurants } from './restaurants.js';
import { allergens } from './dishes.js';
import { buildMenus, modifierGroups } from './menu.js';
import { buildStaffRows, buildTableRows, SEED_PASSWORD } from './staff.js';
import { buildHistory } from './orders.js';
import { env } from '../../config/env.js';
import { clearReadCaches } from '../../lib/cache.js';
import { closeRedis } from '../../lib/redis.js';

const SEED = 20240915;
const BCRYPT_COST = 12;

const TABLES_IN_DELETE_ORDER = [
  'reviews',
  'order_item_modifiers',
  'order_items',
  'orders',
  'dining_sessions',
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

async function insertInChunks(connection, sql, rows, size = 1000) {
  for (let index = 0; index < rows.length; index += size) {
    await connection.query(sql, [rows.slice(index, index + size)]);
  }
}

async function loadHistoryContext(connection) {
  const [tableRows] = await connection.query('SELECT id, restaurant_id FROM dining_tables');
  const tablesByRestaurant = new Map();
  for (const row of tableRows) {
    if (!tablesByRestaurant.has(row.restaurant_id)) tablesByRestaurant.set(row.restaurant_id, []);
    tablesByRestaurant.get(row.restaurant_id).push({ id: row.id });
  }

  const [itemRows] = await connection.query(
    `SELECT mi.id, mi.name, mi.price_paise, cat.restaurant_id
       FROM menu_items mi
       JOIN categories cat ON cat.id = mi.category_id
      WHERE mi.is_available = 1 AND mi.deleted_at IS NULL`,
  );
  const itemsByRestaurant = new Map();
  for (const row of itemRows) {
    if (!itemsByRestaurant.has(row.restaurant_id)) itemsByRestaurant.set(row.restaurant_id, []);
    itemsByRestaurant.get(row.restaurant_id).push({
      id: row.id,
      name: row.name,
      pricePaise: row.price_paise,
    });
  }

  const [optionRows] = await connection.query(
    `SELECT link.menu_item_id, g.id AS group_id, g.min_select, g.max_select,
            m.id AS modifier_id, m.name AS modifier_name, m.price_delta_paise
       FROM menu_item_modifier_groups link
       JOIN modifier_groups g ON g.id = link.group_id
       JOIN modifiers m ON m.group_id = g.id`,
  );
  const modifierOptionsByItem = new Map();
  for (const row of optionRows) {
    if (!modifierOptionsByItem.has(row.menu_item_id)) {
      modifierOptionsByItem.set(row.menu_item_id, new Map());
    }
    const groups = modifierOptionsByItem.get(row.menu_item_id);
    if (!groups.has(row.group_id)) {
      groups.set(row.group_id, {
        groupId: row.group_id,
        minSelect: row.min_select,
        maxSelect: row.max_select,
        modifiers: [],
      });
    }
    groups.get(row.group_id).modifiers.push({
      id: row.modifier_id,
      name: row.modifier_name,
      priceDeltaPaise: row.price_delta_paise,
    });
  }

  return {
    tablesByRestaurant,
    itemsByRestaurant,
    modifierOptionsByItem: new Map(
      [...modifierOptionsByItem].map(([itemId, groups]) => [itemId, [...groups.values()]]),
    ),
  };
}

async function insertHistory(connection, history) {
  const { sessions, orders, reviews, openTableIds } = history;

  await insertInChunks(
    connection,
    'INSERT INTO dining_sessions (table_id, opened_at, closed_at) VALUES ?',
    sessions.map((session) => [session.tableId, session.openedAt, session.closedAt]),
  );

  const [sessionIdRows] = await connection.query('SELECT id FROM dining_sessions ORDER BY id');
  const sessionIdByKey = new Map(sessions.map((session, index) => [session.key, sessionIdRows[index].id]));

  await insertInChunks(
    connection,
    `INSERT INTO orders
       (restaurant_id, session_id, status, subtotal_paise, tax_paise, tax_rate_bps, total_paise,
        idempotency_key, placed_at, accepted_at, preparing_at, ready_at, served_at, cancelled_at, cancellation_reason)
     VALUES ?`,
    orders.map((order) => [
      order.restaurantId,
      sessionIdByKey.get(order.sessionKey),
      order.status,
      order.subtotalPaise,
      order.taxPaise,
      order.taxRateBps,
      order.totalPaise,
      order.key,
      order.placedAt,
      order.acceptedAt,
      order.preparingAt,
      order.readyAt,
      order.servedAt,
      order.cancelledAt,
      order.cancellationReason,
    ]),
  );

  const [orderIdRows] = await connection.query('SELECT id, idempotency_key FROM orders');
  const orderIdByKey = new Map(orderIdRows.map((row) => [row.idempotency_key, row.id]));

  const lineRows = orders.flatMap((order) =>
    order.lines.map((line) => [
      orderIdByKey.get(order.key),
      line.menuItemId,
      line.itemName,
      line.quantity,
      line.unitPricePaise,
      line.note,
    ]),
  );
  await insertInChunks(
    connection,
    'INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price_paise, note) VALUES ?',
    lineRows,
  );

  const [orderItemRows] = await connection.query(
    'SELECT id, order_id FROM order_items ORDER BY id',
  );
  const itemIdsByOrder = new Map();
  for (const row of orderItemRows) {
    if (!itemIdsByOrder.has(row.order_id)) itemIdsByOrder.set(row.order_id, []);
    itemIdsByOrder.get(row.order_id).push(row.id);
  }

  const modifierRows = orders.flatMap((order) => {
    const itemIds = itemIdsByOrder.get(orderIdByKey.get(order.key)) ?? [];
    return order.lines.flatMap((line, index) =>
      line.modifiers.map((modifier) => [
        itemIds[index],
        modifier.id,
        modifier.name,
        modifier.priceDeltaPaise,
      ]),
    );
  });
  if (modifierRows.length > 0) {
    await insertInChunks(
      connection,
      'INSERT INTO order_item_modifiers (order_item_id, modifier_id, modifier_name, price_delta_paise) VALUES ?',
      modifierRows,
    );
  }

  await insertInChunks(
    connection,
    'INSERT INTO reviews (restaurant_id, session_id, rating, body, created_at) VALUES ?',
    reviews.map((review) => [
      review.restaurantId,
      sessionIdByKey.get(review.sessionKey),
      review.rating,
      review.body,
      review.createdAt,
    ]),
  );

  await connection.query(
    `UPDATE restaurants r
       JOIN (SELECT restaurant_id, COUNT(*) AS total, AVG(rating) AS average
               FROM reviews GROUP BY restaurant_id) agg ON agg.restaurant_id = r.id
        SET r.rating_count = agg.total, r.rating_avg = ROUND(agg.average, 2)`,
  );

  if (openTableIds.length > 0) {
    await connection.query('UPDATE dining_tables SET status = ? WHERE id IN (?)', [
      'occupied',
      openTableIds,
    ]);
  }

  return {
    sessions: sessions.length,
    orders: orders.length,
    orderItems: lineRows.length,
    reviews: reviews.length,
  };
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
          timezone, price_band, is_pure_veg)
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

    const historyContext = await loadHistoryContext(connection);
    const history = buildHistory(random, {
      restaurantIds: [...restaurantIdBySlug.values()],
      ...historyContext,
      taxRateBps: env.TAX_RATE_BPS,
    });
    const historyCounts = await insertHistory(connection, history);
    const clearedCacheKeys = await clearReadCaches();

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
        ...historyCounts,
        clearedCacheKeys,
      },
      'seed complete',
    );
  } finally {
    connection.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed()
    .then(() => Promise.all([closePool(), closeRedis()]))
    .catch(async (err) => {
      logger.error({ err }, 'seed failed');
      await Promise.all([closePool(), closeRedis()]);
      process.exit(1);
    });
}
