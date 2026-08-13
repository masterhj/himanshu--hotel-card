import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { env } from './config/env.js';
import { requestId } from './middleware/requestId.js';
import { requestLog } from './middleware/requestLog.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { healthRoutes } from './modules/health/routes.js';
import { restaurantRoutes, cuisineRoutes } from './modules/restaurants/routes.js';
import { menuRoutes } from './modules/menu/routes.js';
import { staffMenuRoutes } from './modules/menu/staffRoutes.js';
import { authRoutes } from './modules/auth/routes.js';
import { staffTableRoutes } from './modules/tables/routes.js';
import { uploadRoutes } from './modules/uploads/routes.js';
import { guestSessionRoutes, staffOrderRoutes } from './modules/orders/routes.js';
import { sessionRoutes, staffSessionRoutes, tableTokenRoutes } from './modules/sessions/routes.js';
import { restaurantReviewRoutes, sessionReviewRoutes } from './modules/reviews/routes.js';
import { assistantRoutes } from './modules/assistant/routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(compression());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(requestId);
  app.use(requestLog);

  app.use('/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/restaurants/:slug/menu', menuRoutes);
  app.use('/api/restaurants/:slug/reviews', restaurantReviewRoutes);
  app.use('/api/restaurants', restaurantRoutes);
  app.use('/api/cuisines', cuisineRoutes);
  app.use('/api/tables', tableTokenRoutes);
  app.use('/api/sessions/:sessionId/review', sessionReviewRoutes);
  app.use('/api/sessions/:sessionId/assistant', assistantRoutes);
  app.use('/api/sessions/:sessionId', guestSessionRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/staff/menu', staffMenuRoutes);
  app.use('/api/staff/tables', staffTableRoutes);
  app.use('/api/staff/sessions', staffSessionRoutes);
  app.use('/api/staff/orders', staffOrderRoutes);
  app.use('/api/staff/uploads', uploadRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
