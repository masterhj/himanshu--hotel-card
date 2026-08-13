import { withTransaction } from '../../db/pool.js';
import * as repository from './repository.js';
import { AppError } from '../../lib/AppError.js';
import { invalidate, restaurantKey } from '../../lib/cache.js';

export async function listForRestaurant(slug, { limit, before }) {
  const restaurantId = await repository.findRestaurantIdBySlug(slug);
  if (!restaurantId) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `No restaurant with slug ${slug}`);
  }

  const reviews = await repository.findByRestaurant(restaurantId, { limit: limit + 1, before });
  const hasMore = reviews.length > limit;
  const page = hasMore ? reviews.slice(0, limit) : reviews;

  return { data: page, nextCursor: hasMore ? page[page.length - 1].id : null };
}

export async function getSessionReview(sessionId) {
  return repository.findBySession(sessionId);
}

export async function createReview(sessionId, { rating, body }) {
  const session = await repository.findSession(sessionId);
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', `No session ${sessionId}`);
  }

  const id = await withTransaction(async (connection) => {
    const reviewId = await repository.insertReview(connection, {
      restaurantId: session.restaurantId,
      sessionId,
      rating,
      body,
    });

    await repository.refreshRating(connection, session.restaurantId);

    return reviewId;
  }).catch((err) => {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'REVIEW_EXISTS', 'This session has already been reviewed');
    }
    throw err;
  });

  await invalidate([restaurantKey(session.slug)]);

  return { id, rating, body };
}
