import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { idParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

const params = z.object({ id: idParam });

const tableBody = z.object({
  label: z.string().trim().min(1).max(40),
  seats: z.number().int().min(1).max(40),
});

export const staffTableRoutes = Router();

staffTableRoutes.use(authenticate);

staffTableRoutes.get('/', asyncHandler(controller.listTables));

staffTableRoutes.post(
  '/',
  requireRole('owner'),
  validate({ body: tableBody }),
  asyncHandler(controller.createTable),
);

staffTableRoutes.patch(
  '/:id',
  requireRole('owner'),
  validate({ params, body: tableBody }),
  asyncHandler(controller.updateTable),
);

staffTableRoutes.delete(
  '/:id',
  requireRole('owner'),
  validate({ params }),
  asyncHandler(controller.deleteTable),
);

staffTableRoutes.post(
  '/:id/qr',
  requireRole('owner'),
  validate({ params }),
  asyncHandler(controller.rotateQrToken),
);
