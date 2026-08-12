import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const QR_TOKEN_BYTES = 16;
const QR_TOKEN_LENGTH = 22;
const REFRESH_TOKEN_BYTES = 32;

export function signAccessToken(staff) {
  return jwt.sign(
    { restaurantId: staff.restaurantId, role: staff.role },
    env.JWT_SECRET,
    { subject: String(staff.id), expiresIn: `${env.ACCESS_TOKEN_TTL_MINUTES}m` },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createRefreshToken() {
  const token = crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function generateQrToken() {
  let value = BigInt(`0x${crypto.randomBytes(QR_TOKEN_BYTES).toString('hex')}`);
  let encoded = '';

  while (value > 0n) {
    encoded = BASE62[Number(value % 62n)] + encoded;
    value /= 62n;
  }

  return encoded.padStart(QR_TOKEN_LENGTH, '0');
}
