import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { rateLimit } from '../../lib/rateLimit.js';
import { slugParam } from '../../lib/schemas.js';
import * as controller from './controller.js';

const loginBody = z.object({
  restaurantSlug: slugParam,
  email: z.email().max(190),
  password: z.string().min(8).max(200),
});

const byIp = rateLimit({
  name: 'auth',
  limit: 10,
  windowSeconds: 900,
  identify: (req) => req.ip,
});

export const authRoutes = Router();

authRoutes.post('/login', byIp, validate({ body: loginBody }), asyncHandler(controller.login));
authRoutes.post('/refresh', byIp, asyncHandler(controller.refresh));
authRoutes.post('/logout', asyncHandler(controller.logout));
authRoutes.get('/me', authenticate, asyncHandler(controller.me));
