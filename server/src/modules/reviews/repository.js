import { pool } from '../../db/pool.js';

export async function findRestaurantIdBySlug(slug) {
  const [rows] = await pool.query(
    'SELECT id FROM restaurants WHERE slug = ? AND is_active = 1',
    [slug],
  );

  return rows.length ? rows[0].id : null;
}

export async function findByRestaurant(restaurantId, { limit, before }) {
  const params = [restaurantId];
  let keyset = '';

  if (before) {
    keyset = 'AND id < ?';
    params.push(before);
  }

  params.push(limit);

  const [rows] = await pool.query(
    `SELECT id, rating, body, created_at
       FROM reviews
      WHERE restaurant_id = ? ${keyset}
      ORDER BY id DESC
      LIMIT ?`,
    params,
  );

  return rows.map((row) => ({
    id: row.id,
    rating: row.rating,
    body: row.body,
    createdAt: row.created_at,
  }));
}

export async function findSession(sessionId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.closed_at, t.restaurant_id, r.slug
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
       JOIN restaurants r ON r.id = t.restaurant_id
      WHERE s.id = ?`,
    [sessionId],
  );

  return rows.length
    ? {
        id: rows[0].id,
        closedAt: rows[0].closed_at,
        restaurantId: rows[0].restaurant_id,
        slug: rows[0].slug,
      }
    : null;
}

export async function findBySession(sessionId) {
  const [rows] = await pool.query(
    'SELECT id, rating, body, created_at FROM reviews WHERE session_id = ?',
    [sessionId],
  );

  return rows.length
    ? { id: rows[0].id, rating: rows[0].rating, body: rows[0].body, createdAt: rows[0].created_at }
    : null;
}

export async function insertReview(connection, { restaurantId, sessionId, rating, body }) {
  const [result] = await connection.query(
    'INSERT INTO reviews (restaurant_id, session_id, rating, body) VALUES (?, ?, ?, ?)',
    [restaurantId, sessionId, rating, body],
  );

  return result.insertId;
}

export async function refreshRating(connection, restaurantId) {
  await connection.query(
    `UPDATE restaurants r
       JOIN (SELECT COUNT(*) AS total, AVG(rating) AS average
               FROM reviews WHERE restaurant_id = ?) agg
        SET r.rating_count = agg.total, r.rating_avg = ROUND(agg.average, 2)
      WHERE r.id = ?`,
    [restaurantId, restaurantId],
  );
}
