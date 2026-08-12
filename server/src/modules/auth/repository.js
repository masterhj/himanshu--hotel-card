import { pool } from '../../db/pool.js';

function mapStaff(row) {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    email: row.email,
    role: row.role,
    passwordHash: row.password_hash,
  };
}

export async function findStaffByEmail(restaurantSlug, email) {
  const [rows] = await pool.query(
    `SELECT s.id, s.restaurant_id, s.name, s.email, s.role, s.password_hash
       FROM staff_users s
       JOIN restaurants r ON r.id = s.restaurant_id
      WHERE r.slug = ? AND s.email = ? AND s.is_active = 1`,
    [restaurantSlug, email],
  );

  return rows.length ? mapStaff(rows[0]) : null;
}

export async function findStaffById(id) {
  const [rows] = await pool.query(
    `SELECT s.id, s.restaurant_id, s.name, s.email, s.role, s.password_hash
       FROM staff_users s
      WHERE s.id = ? AND s.is_active = 1`,
    [id],
  );

  return rows.length ? mapStaff(rows[0]) : null;
}

export async function insertRefreshToken({ staffUserId, familyId, tokenHash, expiresAt }) {
  await pool.query(
    `INSERT INTO refresh_tokens (staff_user_id, family_id, token_hash, expires_at)
     VALUES (?, ?, ?, ?)`,
    [staffUserId, familyId, tokenHash, expiresAt],
  );
}

export async function findRefreshToken(tokenHash) {
  const [rows] = await pool.query(
    `SELECT id, staff_user_id, family_id, expires_at, revoked_at
       FROM refresh_tokens
      WHERE token_hash = ?`,
    [tokenHash],
  );

  if (rows.length === 0) return null;

  return {
    id: rows[0].id,
    staffUserId: rows[0].staff_user_id,
    familyId: rows[0].family_id,
    expiresAt: rows[0].expires_at,
    revokedAt: rows[0].revoked_at,
  };
}

export async function revokeToken(id) {
  await pool.query(
    'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL',
    [id],
  );
}

export async function revokeFamily(familyId) {
  const [result] = await pool.query(
    'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE family_id = ? AND revoked_at IS NULL',
    [familyId],
  );

  return result.affectedRows;
}
