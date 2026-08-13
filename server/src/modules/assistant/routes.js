import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { rateLimit } from '../../lib/rateLimit.js';
import { idParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

const params = z.object({ sessionId: idParam });

const askBody = z.object({
  message: z.string().trim().min(1).max(500),
});

const perSession = rateLimit({
  name: 'assistant',
  limit: 20,
  windowSeconds: 3600,
  identify: (req) => req.params.sessionId,
});

export const assistantRoutes = Router({ mergeParams: true });

assistantRoutes.get('/', validate({ params }), asyncHandler(controller.getHistory));

assistantRoutes.post(
  '/',
  perSession,
  validate({ params, body: askBody }),
  asyncHandler(controller.ask),
);
