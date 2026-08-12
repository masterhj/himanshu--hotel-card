import * as repository from './repository.js';
import { decodeCursor, encodeCursor } from './cursor.js';

export async function listRestaurants({ limit, cursor }) {
  const decoded = cursor ? decodeCursor(cursor) : null;
  const page = await repository.findActive({ limit: limit + 1, cursor: decoded });

  const hasMore = page.length > limit;
  const restaurants = hasMore ? page.slice(0, limit) : page;

  const cuisines = await repository.findCuisinesFor(restaurants.map((r) => r.id));
  const byRestaurant = new Map(restaurants.map((r) => [r.id, r]));
  for (const cuisine of cuisines) {
    byRestaurant.get(cuisine.restaurantId).cuisines.push({ name: cuisine.name, slug: cuisine.slug });
  }

  return {
    data: restaurants,
    nextCursor: hasMore ? encodeCursor(restaurants[restaurants.length - 1]) : null,
  };
}
