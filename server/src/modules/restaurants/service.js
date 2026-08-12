import * as repository from './repository.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { isOpenAt } from '../../lib/openingHours.js';
import { AppError } from '../../lib/AppError.js';

export async function listRestaurants({ limit, cursor, search, cuisine, vegOnly, priceBands }) {
  const decoded = cursor ? decodeCursor(cursor) : null;
  const page = await repository.findActive({
    limit: limit + 1,
    cursor: decoded,
    search,
    cuisine,
    vegOnly,
    priceBands,
  });

  const hasMore = page.length > limit;
  const restaurants = hasMore ? page.slice(0, limit) : page;

  const cuisines = await repository.findCuisinesFor(restaurants.map((r) => r.id));
  const byRestaurant = new Map(restaurants.map((r) => [r.id, r]));
  for (const entry of cuisines) {
    byRestaurant.get(entry.restaurantId).cuisines.push({ name: entry.name, slug: entry.slug });
  }

  return {
    data: restaurants,
    nextCursor: hasMore ? encodeCursor(restaurants[restaurants.length - 1]) : null,
  };
}

export async function getRestaurant(slug) {
  const restaurant = await repository.findBySlug(slug);
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `No restaurant with slug ${slug}`);
  }

  const [cuisines, openingHours] = await Promise.all([
    repository.findCuisinesFor([restaurant.id]),
    repository.findOpeningHoursFor(restaurant.id),
  ]);

  restaurant.cuisines = cuisines.map((entry) => ({ name: entry.name, slug: entry.slug }));

  return {
    ...restaurant,
    openingHours,
    isOpenNow: isOpenAt(openingHours, restaurant.timezone),
  };
}

export async function listCuisines() {
  return { data: await repository.findAllCuisines() };
}
