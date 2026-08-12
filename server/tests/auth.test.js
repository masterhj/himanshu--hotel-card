import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { login, SEED_PASSWORD } from './helpers/login.js';

const app = createApp();

function refreshCookie(cookies) {
  return cookies.find((cookie) => cookie.startsWith('rc_refresh='));
}

describe('POST /api/auth/login', () => {
  it('returns an access token and sets an httpOnly refresh cookie', async () => {
    const response = await request(app).post('/api/auth/login').send({
      restaurantSlug: 'kebab-kothi',
      email: 'owner@kebab-kothi.test',
      password: SEED_PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(response.body.accessToken).toBeTruthy();
    expect(response.body.user.role).toBe('owner');
    expect(response.body.user.email).toBe('owner@kebab-kothi.test');
    expect(response.body.user.passwordHash).toBeUndefined();

    const cookie = refreshCookie(response.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api/auth');
  });

  it('rejects a wrong password', async () => {
    const response = await request(app).post('/api/auth/login').send({
      restaurantSlug: 'kebab-kothi',
      email: 'owner@kebab-kothi.test',
      password: 'not-the-password',
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('answers an unknown email exactly as it answers a wrong password', async () => {
    const response = await request(app).post('/api/auth/login').send({
      restaurantSlug: 'kebab-kothi',
      email: 'nobody@kebab-kothi.test',
      password: SEED_PASSWORD,
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('refuses a valid account against the wrong restaurant', async () => {
    const response = await request(app).post('/api/auth/login').send({
      restaurantSlug: 'bay-leaf-bistro',
      email: 'owner@kebab-kothi.test',
      password: SEED_PASSWORD,
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rate limits repeated attempts from one address', async () => {
    const attempt = () =>
      request(app).post('/api/auth/login').send({
        restaurantSlug: 'kebab-kothi',
        email: 'owner@kebab-kothi.test',
        password: 'wrong',
      });

    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      lastStatus = (await attempt()).status;
    }

    expect(lastStatus).toBe(429);
  });
});

describe('refresh token rotation', () => {
  it('rotates the refresh token and issues a fresh access token', async () => {
    const session = await login(app, 'kebab-kothi');

    const response = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', session.cookies);

    expect(response.status).toBe(200);
    expect(response.body.accessToken).toBeTruthy();
    expect(refreshCookie(response.headers['set-cookie'])).not.toBe(
      refreshCookie(session.cookies),
    );
  });

  it('revokes the whole family when a used token is replayed', async () => {
    const session = await login(app, 'kebab-kothi');

    const rotated = await request(app).post('/api/auth/refresh').set('Cookie', session.cookies);
    expect(rotated.status).toBe(200);

    const replay = await request(app).post('/api/auth/refresh').set('Cookie', session.cookies);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    const afterReuse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', rotated.headers['set-cookie']);

    expect(afterReuse.status).toBe(401);
  });

  it('rejects a refresh with no cookie', async () => {
    const response = await request(app).post('/api/auth/refresh');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('NO_REFRESH_TOKEN');
  });

  it('stops accepting a refresh token after logout', async () => {
    const session = await login(app, 'kebab-kothi');

    const loggedOut = await request(app).post('/api/auth/logout').set('Cookie', session.cookies);
    expect(loggedOut.status).toBe(204);

    const response = await request(app).post('/api/auth/refresh').set('Cookie', session.cookies);
    expect(response.status).toBe(401);
  });
});

describe('GET /api/auth/me', () => {
  it('describes the signed-in staff member', async () => {
    const session = await login(app, 'kebab-kothi', 'kitchen');

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('kitchen');
    expect(response.body.restaurantId).toBe(session.user.restaurantId);
  });

  it('rejects a request with no token', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a tampered token', async () => {
    const session = await login(app, 'kebab-kothi');

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${session.accessToken.slice(0, -3)}xyz`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_TOKEN');
  });
});
