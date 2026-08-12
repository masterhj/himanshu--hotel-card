import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/authenticate.js';
import { rejectPriceFields } from '../../middleware/rejectPriceFields.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { rateLimit } from '../../lib/rateLimit.js';
import { idParam } from '../../lib/schemas.js';
import { ORDER_STATUSES } from './statusMachine.js';
import * as controller from './controller.js';

const sessionParams = z.object({ sessionId: idParam });
const orderParams = z.object({ sessionId: idParam, orderId: idParam });

const createBody = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(99),
        note: z.string().trim().max(200).nullish(),
        modifierIds: z.array(z.number().int().positive()).max(20).default([]),
      }),
    )
    .min(1)
    .max(50),
});

const idempotencyHeader = z.object({
  'idempotency-key': z
    .string({ error: 'An Idempotency-Key header is required' })
    .trim()
    .min(8)
    .max(80),
});

const perSession = rateLimit({
  name: 'orders',
  limit: 40,
  windowSeconds: 3600,
  identify: (req) => req.params.sessionId,
});

export const guestSessionRoutes = Router({ mergeParams: true });

guestSessionRoutes.post(
  '/orders',
  perSession,
  rejectPriceFields,
  validate({ params: sessionParams, headers: idempotencyHeader, body: createBody }),
  asyncHandler(controller.createOrder),
);

guestSessionRoutes.get(
  '/orders',
  validate({ params: sessionParams }),
  asyncHandler(controller.listSessionOrders),
);

guestSessionRoutes.post(
  '/orders/:orderId/cancel',
  validate({ params: orderParams }),
  asyncHandler(controller.cancelOrder),
);

guestSessionRoutes.get(
  '/bill',
  validate({ params: sessionParams }),
  asyncHandler(controller.getBill),
);

const transitionBody = z.object({
  to: z.enum(ORDER_STATUSES),
  reason: z.string().trim().min(3).max(200).optional(),
});

export const staffOrderRoutes = Router();

staffOrderRoutes.use(authenticate);

staffOrderRoutes.get('/', asyncHandler(controller.getBoard));

staffOrderRoutes.post(
  '/:id/transition',
  validate({ params: z.object({ id: idParam }), body: transitionBody }),
  asyncHandler(controller.transitionOrder),
);
