import request from 'supertest';

export const SEED_PASSWORD = 'password123';

export async function login(app, restaurantSlug, role = 'owner') {
  const response = await request(app).post('/api/auth/login').send({
    restaurantSlug,
    email: `${role}@${restaurantSlug}.test`,
    password: SEED_PASSWORD,
  });

  if (response.status !== 200) {
    throw new Error(`Login failed for ${role}@${restaurantSlug}: ${response.status}`);
  }

  return {
    accessToken: response.body.accessToken,
    user: response.body.user,
    cookies: response.headers['set-cookie'],
  };
}

export function bearer(session) {
  return { Authorization: `Bearer ${session.accessToken}` };
}
