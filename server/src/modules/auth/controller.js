import * as service from './service.js';
import { env, isProduction } from '../../config/env.js';

const COOKIE_NAME = 'rc_refresh';
const COOKIE_PATH = '/api/auth';
const DAY_MS = 86_400_000;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * DAY_MS,
  };
}

export async function login(req, res) {
  const { accessToken, refreshToken, user } = await service.login(req.validated.body);

  res.cookie(COOKIE_NAME, refreshToken, cookieOptions());
  res.status(200).json({ accessToken, user });
}

export async function refresh(req, res) {
  const { accessToken, refreshToken, user } = await service.refresh(req.cookies[COOKIE_NAME]);

  res.cookie(COOKIE_NAME, refreshToken, cookieOptions());
  res.status(200).json({ accessToken, user });
}

export async function logout(req, res) {
  await service.logout(req.cookies[COOKIE_NAME]);

  res.clearCookie(COOKIE_NAME, { path: COOKIE_PATH });
  res.status(204).end();
}

export async function me(req, res) {
  res.json(await service.currentUser(req.staff.id));
}
