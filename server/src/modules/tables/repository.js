import { pool } from '../../db/pool.js';

function mapTable(row) {
  return {
    id: row.id,
    label: row.label,
    seats: row.seats,
    qrToken: row.qr_token,
    status: row.status,
    openSessionId: row.open_session_id ?? null,
  };
}

export async function findAll(restaurantId) {
  const [rows] = await pool.query(
    `SELECT t.id, t.label, t.seats, t.qr_token, t.status, s.id AS open_session_id
       FROM dining_tables t
       LEFT JOIN dining_sessions s ON s.open_table_id = t.id
      WHERE t.restaurant_id = ?
      ORDER BY t.label`,
    [restaurantId],
  );

  return rows.map(mapTable);
}

export async function findById(restaurantId, tableId) {
  const [rows] = await pool.query(
    `SELECT id, label, seats, qr_token, status
       FROM dining_tables
      WHERE restaurant_id = ? AND id = ?`,
    [restaurantId, tableId],
  );

  return rows.length ? mapTable(rows[0]) : null;
}

export async function insert(restaurantId, { label, seats, qrToken }) {
  const [result] = await pool.query(
    'INSERT INTO dining_tables (restaurant_id, label, seats, qr_token) VALUES (?, ?, ?, ?)',
    [restaurantId, label, seats, qrToken],
  );

  return result.insertId;
}

export async function update(restaurantId, tableId, { label, seats }) {
  const [result] = await pool.query(
    'UPDATE dining_tables SET label = ?, seats = ? WHERE restaurant_id = ? AND id = ?',
    [label, seats, restaurantId, tableId],
  );

  return result.affectedRows;
}

export async function remove(restaurantId, tableId) {
  const [result] = await pool.query(
    'DELETE FROM dining_tables WHERE restaurant_id = ? AND id = ?',
    [restaurantId, tableId],
  );

  return result.affectedRows;
}

export async function rotateQrToken(restaurantId, tableId, qrToken) {
  const [result] = await pool.query(
    'UPDATE dining_tables SET qr_token = ? WHERE restaurant_id = ? AND id = ?',
    [qrToken, restaurantId, tableId],
  );

  return result.affectedRows;
}
