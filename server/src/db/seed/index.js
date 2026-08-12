import { pool, closePool } from '../pool.js';
import { logger } from '../../lib/logger.js';
import { createRandom } from './random.js';
import { cities } from './cities.js';
import { cuisines, restaurants } from './restaurants.js';

const SEED = 20240915;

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

function buildSearchText(restaurant, cuisineNames) {
  return [restaurant.name, restaurant.description, ...cuisineNames].join(' ');
}

function buildRestaurantRows(random, cuisineNameBySlug) {
  const seenSlugs = new Set();

  return restaurants.map((restaurant) => {
    const city = cities[restaurant.city];
    const slug = slugify(restaurant.name);
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate restaurant slug in seed data: ${slug}`);
    }
    seenSlugs.add(slug);

    const cuisineNames = restaurant.cuisines.map((s) => cuisineNameBySlug.get(s));
    if (cuisineNames.some((n) => !n)) {
      throw new Error(`Unknown cuisine slug for ${restaurant.name}`);
    }

    return [
      restaurant.name,
      slug,
      restaurant.description,
      buildSearchText(restaurant, cuisineNames),
      `${random.int(1, 240)} ${random.pick(city.streets)}`,
      restaurant.city,
      Number(random.jitter(city.lat, 0.045).toFixed(6)),
      Number(random.jitter(city.lng, 0.045).toFixed(6)),
      `+91 ${random.int(6, 9)}${String(random.int(0, 999999999)).padStart(9, '0')}`,
      'Asia/Kolkata',
      restaurant.priceBand,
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
  for (const table of ['opening_hours', 'restaurant_cuisines', 'restaurants', 'cuisines']) {
    await connection.query(`TRUNCATE TABLE ${table}`);
  }
  await connection.query('SET FOREIGN_KEY_CHECKS = 1');
}

export async function seed() {
  const random = createRandom(SEED);
  const connection = await pool.getConnection();

  try {
    await truncateAll(connection);

    await connection.query('INSERT INTO cuisines (name, slug) VALUES ?', [
      cuisines.map((c) => [c.name, c.slug]),
    ]);
    const [cuisineRows] = await connection.query('SELECT id, name, slug FROM cuisines');
    const cuisineIdBySlug = new Map(cuisineRows.map((row) => [row.slug, row.id]));
    const cuisineNameBySlug = new Map(cuisineRows.map((row) => [row.slug, row.name]));

    await connection.query(
      `INSERT INTO restaurants
         (name, slug, description, search_text, address_line, city, lat, lng, phone,
          timezone, price_band, rating_avg, rating_count)
       VALUES ?`,
      [buildRestaurantRows(random, cuisineNameBySlug)],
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

    logger.info(
      {
        cuisines: cuisines.length,
        restaurants: restaurants.length,
        cuisineLinks: cuisineLinks.length,
        openingHours: hoursRows.length,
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
