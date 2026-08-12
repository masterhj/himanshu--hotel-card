import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { slugParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  cuisine: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'Must be a cuisine slug')
    .max(60)
    .optional(),
  veg: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  priceBand: z
    .string()
    .regex(/^[1-4](,[1-4])*$/, 'Must be comma-separated bands between 1 and 4')
    .transform((value) => [...new Set(value.split(',').map(Number))])
    .optional(),
});

export const restaurantRoutes = Router();

restaurantRoutes.get('/', validate({ query: listQuery }), asyncHandler(controller.listRestaurants));

restaurantRoutes.get(
  '/:slug',
  validate({ params: z.object({ slug: slugParam }) }),
  asyncHandler(controller.getRestaurant),
);

export const cuisineRoutes = Router();

cuisineRoutes.get('/', asyncHandler(controller.listCuisines));
