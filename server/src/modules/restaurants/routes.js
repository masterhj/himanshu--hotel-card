import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import * as controller from './controller.js';

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).optional(),
});

export const restaurantRoutes = Router();

restaurantRoutes.get(
  '/',
  validate({ query: listQuery }),
  asyncHandler(controller.listRestaurants),
);
