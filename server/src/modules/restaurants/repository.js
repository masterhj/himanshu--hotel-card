import { pool } from '../../db/pool.js';

const LIST_COLUMNS = `
  r.id, r.name, r.slug, r.description, r.address_line, r.city, r.lat, r.lng,
  r.phone, r.timezone, r.cover_image_key, r.price_band, r.is_pure_veg,
  r.rating_avg, r.rating_count
`;

const BOOLEAN_OPERATORS = /[+\-><()~*"@]/g;
const MIN_TOKEN_LENGTH = 2;

function mapRestaurant(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    addressLine: row.address_line,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    phone: row.phone,
    timezone: row.timezone,
    coverImageKey: row.cover_image_key,
    priceBand: row.price_band,
    isPureVeg: Boolean(row.is_pure_veg),
    ratingAvg: row.rating_avg,
    ratingCount: row.rating_count,
    cuisines: [],
  };
}

function toBooleanQuery(term) {
  const tokens = term
    .replace(BOOLEAN_OPERATORS, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= MIN_TOKEN_LENGTH);

  return tokens.map((token) => `+${token}*`).join(' ');
}

export async function findActive({ limit, cursor, search, cuisine, vegOnly, priceBands }) {
  const params = [];
  const conditions = ['r.is_active = 1'];
  let join = '';

  if (cuisine) {
    join = `JOIN restaurant_cuisines rc ON rc.restaurant_id = r.id
            JOIN cuisines c ON c.id = rc.cuisine_id AND c.slug = ?`;
    params.push(cuisine);
  }

  const booleanQuery = search ? toBooleanQuery(search) : '';
  if (booleanQuery) {
    conditions.push('MATCH (r.search_text) AGAINST (? IN BOOLEAN MODE)');
    params.push(booleanQuery);
  }

  if (vegOnly) {
    conditions.push('r.is_pure_veg = 1');
  }

  if (priceBands?.length) {
    conditions.push(`r.price_band IN (${priceBands.map(() => '?').join(', ')})`);
    params.push(...priceBands);
  }

  if (cursor) {
    conditions.push('(r.rating_avg < ? OR (r.rating_avg = ? AND r.id > ?))');
    params.push(cursor.ratingAvg, cursor.ratingAvg, cursor.id);
  }

  params.push(limit);

  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS}
       FROM restaurants r
       ${join}
      WHERE ${conditions.join(' AND ')}
      ORDER BY r.rating_avg DESC, r.id ASC
      LIMIT ?`,
    params,
  );

  return rows.map(mapRestaurant);
}

export async function findBySlug(slug) {
  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS}
       FROM restaurants r
      WHERE r.slug = ? AND r.is_active = 1`,
    [slug],
  );

  return rows.length ? mapRestaurant(rows[0]) : null;
}

export async function findCuisinesFor(restaurantIds) {
  if (restaurantIds.length === 0) return [];

  const [rows] = await pool.query(
    `SELECT rc.restaurant_id, c.name, c.slug
       FROM restaurant_cuisines rc
       JOIN cuisines c ON c.id = rc.cuisine_id
      WHERE rc.restaurant_id IN (?)
      ORDER BY c.name`,
    [restaurantIds],
  );

  return rows.map((row) => ({
    restaurantId: row.restaurant_id,
    name: row.name,
    slug: row.slug,
  }));
}

export async function findOpeningHoursFor(restaurantId) {
  const [rows] = await pool.query(
    `SELECT day_of_week, opens_at, closes_at
       FROM opening_hours
      WHERE restaurant_id = ?
      ORDER BY day_of_week, opens_at`,
    [restaurantId],
  );

  return rows.map((row) => ({
    dayOfWeek: row.day_of_week,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
  }));
}

export async function findAllCuisines() {
  const [rows] = await pool.query(
    `SELECT c.name, c.slug, COUNT(r.id) AS restaurant_count
       FROM cuisines c
       LEFT JOIN restaurant_cuisines rc ON rc.cuisine_id = c.id
       LEFT JOIN restaurants r ON r.id = rc.restaurant_id AND r.is_active = 1
      GROUP BY c.id, c.name, c.slug
      ORDER BY c.name`,
  );

  return rows.map((row) => ({
    name: row.name,
    slug: row.slug,
    restaurantCount: Number(row.restaurant_count),
  }));
}
