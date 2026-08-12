import { pool } from '../../db/pool.js';

export async function resolveQrToken(qrToken) {
  const [rows] = await pool.query(
    `SELECT t.id AS table_id, t.label, t.seats, t.status,
            r.id AS restaurant_id, r.name AS restaurant_name, r.slug, r.timezone,
            s.id AS session_id, s.opened_at
       FROM dining_tables t
       JOIN restaurants r ON r.id = t.restaurant_id
       LEFT JOIN dining_sessions s ON s.open_table_id = t.id
      WHERE t.qr_token = ? AND r.is_active = 1`,
    [qrToken],
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  return {
    restaurant: {
      id: row.restaurant_id,
      name: row.restaurant_name,
      slug: row.slug,
      timezone: row.timezone,
    },
    table: { id: row.table_id, label: row.label, seats: row.seats, status: row.status },
    session: row.session_id ? { id: row.session_id, openedAt: row.opened_at } : null,
  };
}

export async function findById(sessionId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.opened_at, s.closed_at,
            t.id AS table_id, t.label,
            r.id AS restaurant_id, r.name AS restaurant_name, r.slug
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
       JOIN restaurants r ON r.id = t.restaurant_id
      WHERE s.id = ?`,
    [sessionId],
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  return {
    id: row.id,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    table: { id: row.table_id, label: row.label },
    restaurant: { id: row.restaurant_id, name: row.restaurant_name, slug: row.slug },
  };
}

export async function findTable(restaurantId, tableId) {
  const [rows] = await pool.query(
    'SELECT id, label FROM dining_tables WHERE restaurant_id = ? AND id = ?',
    [restaurantId, tableId],
  );

  return rows.length ? { id: rows[0].id, label: rows[0].label } : null;
}

export async function findStaffSession(restaurantId, sessionId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.closed_at, s.table_id
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
      WHERE t.restaurant_id = ? AND s.id = ?`,
    [restaurantId, sessionId],
  );

  return rows.length
    ? { id: rows[0].id, closedAt: rows[0].closed_at, tableId: rows[0].table_id }
    : null;
}

export async function insertSession(connection, tableId) {
  const [result] = await connection.query(
    'INSERT INTO dining_sessions (table_id) VALUES (?)',
    [tableId],
  );

  return result.insertId;
}

export async function setTableStatus(connection, restaurantId, tableId, status) {
  await connection.query(
    'UPDATE dining_tables SET status = ? WHERE restaurant_id = ? AND id = ?',
    [status, restaurantId, tableId],
  );
}

export async function countLiveOrders(connection, sessionId) {
  const [rows] = await connection.query(
    'SELECT COUNT(*) AS live FROM orders WHERE session_id = ? AND is_open = 1',
    [sessionId],
  );

  return Number(rows[0].live);
}

export async function closeSession(connection, sessionId) {
  const [result] = await connection.query(
    'UPDATE dining_sessions SET closed_at = CURRENT_TIMESTAMP WHERE id = ? AND closed_at IS NULL',
    [sessionId],
  );

  return result.affectedRows;
}
