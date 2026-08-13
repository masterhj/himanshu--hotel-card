import { pool } from '../../db/pool.js';

export async function findSession(sessionId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.closed_at, t.restaurant_id, r.slug, r.name
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
       JOIN restaurants r ON r.id = t.restaurant_id
      WHERE s.id = ?`,
    [sessionId],
  );

  if (rows.length === 0) return null;

  return {
    id: rows[0].id,
    closedAt: rows[0].closed_at,
    restaurantId: rows[0].restaurant_id,
    slug: rows[0].slug,
    restaurantName: rows[0].name,
  };
}

export async function findRecentMessages(sessionId, limit) {
  const [rows] = await pool.query(
    `SELECT role, content
       FROM assistant_messages
      WHERE session_id = ?
      ORDER BY id DESC
      LIMIT ?`,
    [sessionId, limit],
  );

  return rows.reverse().map((row) => ({ role: row.role, content: row.content }));
}

export async function insertMessage(sessionId, role, content) {
  await pool.query('INSERT INTO assistant_messages (session_id, role, content) VALUES (?, ?, ?)', [
    sessionId,
    role,
    content,
  ]);
}
