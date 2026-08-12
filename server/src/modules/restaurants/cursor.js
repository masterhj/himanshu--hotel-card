import { z } from 'zod';
import { AppError } from '../../lib/AppError.js';

const payloadSchema = z.object({
  ratingAvg: z.number().min(0).max(5),
  id: z.number().int().positive(),
});

export function encodeCursor(restaurant) {
  const payload = JSON.stringify({ ratingAvg: restaurant.ratingAvg, id: restaurant.id });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeCursor(raw) {
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new AppError(400, 'INVALID_CURSOR', 'Cursor is not a valid pagination token');
  }

  const result = payloadSchema.safeParse(parsed);
  if (!result.success) {
    throw new AppError(400, 'INVALID_CURSOR', 'Cursor is not a valid pagination token');
  }

  return result.data;
}
