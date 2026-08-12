import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { idParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

const params = z.object({ id: idParam });

const qrParams = z.object({
  qrToken: z.string().regex(/^[0-9A-Za-z]{22}$/, 'Must be a table QR token'),
});

const openBody = z.object({ tableId: z.number().int().positive() });

export const tableTokenRoutes = Router();

tableTokenRoutes.get(
  '/:qrToken',
  validate({ params: qrParams }),
  asyncHandler(controller.resolveQrToken),
);

export const sessionRoutes = Router();

sessionRoutes.get('/:id', validate({ params }), asyncHandler(controller.getSession));

export const staffSessionRoutes = Router();

staffSessionRoutes.use(authenticate);

staffSessionRoutes.post(
  '/',
  requireRole('owner', 'waiter'),
  validate({ body: openBody }),
  asyncHandler(controller.openSession),
);

staffSessionRoutes.post(
  '/:id/close',
  requireRole('owner', 'waiter'),
  validate({ params }),
  asyncHandler(controller.closeSession),
);
