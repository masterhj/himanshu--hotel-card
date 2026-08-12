import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import * as controller from './controller.js';

const uploadBody = z.object({
  purpose: z.enum(['menu-item', 'restaurant-cover']),
  contentType: z.string().min(1).max(100),
  contentLength: z.number().int().positive(),
});

export const uploadRoutes = Router();

uploadRoutes.post(
  '/',
  authenticate,
  requireRole('owner'),
  validate({ body: uploadBody }),
  asyncHandler(controller.createUpload),
);
