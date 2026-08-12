import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { idParam, slugParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  before: z.coerce.number().int().positive().optional(),
});

const reviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(1).max(1000),
});

export const restaurantReviewRoutes = Router({ mergeParams: true });

restaurantReviewRoutes.get(
  '/',
  validate({ params: z.object({ slug: slugParam }), query: listQuery }),
  asyncHandler(controller.listForRestaurant),
);

export const sessionReviewRoutes = Router({ mergeParams: true });

sessionReviewRoutes.get(
  '/',
  validate({ params: z.object({ sessionId: idParam }) }),
  asyncHandler(controller.getSessionReview),
);

sessionReviewRoutes.post(
  '/',
  validate({ params: z.object({ sessionId: idParam }), body: reviewBody }),
  asyncHandler(controller.createReview),
);
