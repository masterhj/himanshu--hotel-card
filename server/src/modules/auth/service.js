import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import * as repository from './repository.js';
import { AppError } from '../../lib/AppError.js';
import { createRefreshToken, hashToken, signAccessToken } from '../../lib/tokens.js';
import { logger } from '../../lib/logger.js';
import { env } from '../../config/env.js';

const UNKNOWN_USER_HASH = '$2b$12$NIBNEx3G6n.QNxhNyNvoqOuA3bJK0Z.swDcgY4HgdD9x7bfIRYd5O';
const DAY_MS = 86_400_000;

function publicUser(staff) {
  return {
    id: staff.id,
    restaurantId: staff.restaurantId,
    name: staff.name,
    email: staff.email,
    role: staff.role,
  };
}

async function issueSession(staff, familyId) {
  const { token, tokenHash } = createRefreshToken();

  await repository.insertRefreshToken({
    staffUserId: staff.id,
    familyId,
    tokenHash,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS),
  });

  return {
    accessToken: signAccessToken(staff),
    refreshToken: token,
    user: publicUser(staff),
  };
}

export async function login({ restaurantSlug, email, password }) {
  const staff = await repository.findStaffByEmail(restaurantSlug, email);
  const matches = await bcrypt.compare(password, staff?.passwordHash ?? UNKNOWN_USER_HASH);

  if (!staff || !matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }

  return issueSession(staff, crypto.randomUUID());
}

export async function refresh(rawToken) {
  if (!rawToken) {
    throw new AppError(401, 'NO_REFRESH_TOKEN', 'No refresh token was presented');
  }

  const stored = await repository.findRefreshToken(hashToken(rawToken));
  if (!stored) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is not recognised');
  }

  if (stored.revokedAt) {
    const revoked = await repository.revokeFamily(stored.familyId);
    logger.warn(
      { familyId: stored.familyId, staffUserId: stored.staffUserId, revoked },
      'refresh token reuse detected, family revoked',
    );
    throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token was already used, sign in again');
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
  }

  const staff = await repository.findStaffById(stored.staffUserId);
  if (!staff) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is not recognised');
  }

  await repository.revokeToken(stored.id);

  return issueSession(staff, stored.familyId);
}

export async function logout(rawToken) {
  if (!rawToken) return;

  const stored = await repository.findRefreshToken(hashToken(rawToken));
  if (stored) {
    await repository.revokeFamily(stored.familyId);
  }
}

export async function currentUser(staffId) {
  const staff = await repository.findStaffById(staffId);
  if (!staff) {
    throw new AppError(401, 'UNAUTHENTICATED', 'This account is no longer active');
  }

  return publicUser(staff);
}
