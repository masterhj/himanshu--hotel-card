import { pool } from '../../db/pool.js';

const LIST_COLUMNS = `
  r.id, r.name, r.slug, r.description, r.address_line, r.city, r.lat, r.lng,
  r.phone, r.timezone, r.cover_image_key, r.price_band, r.rating_avg, r.rating_count
`;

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
    ratingAvg: row.rating_avg,
    ratingCount: row.rating_count,
    cuisines: [],
  };
}

export async function findActive({ limit, cursor }) {
  const params = [];
  let keyset = '';

  if (cursor) {
    keyset = 'AND (r.rating_avg < ? OR (r.rating_avg = ? AND r.id > ?))';
    params.push(cursor.ratingAvg, cursor.ratingAvg, cursor.id);
  }

  params.push(limit);

  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS}
       FROM restaurants r
      WHERE r.is_active = 1 ${keyset}
      ORDER BY r.rating_avg DESC, r.id ASC
      LIMIT ?`,
    params,
  );

  return rows.map(mapRestaurant);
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
