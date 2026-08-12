import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { slugParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

export const menuRoutes = Router({ mergeParams: true });

menuRoutes.get(
  '/',
  validate({ params: z.object({ slug: slugParam }) }),
  asyncHandler(controller.getMenu),
);
