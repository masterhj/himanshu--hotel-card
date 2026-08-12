import express from 'express';
import helmet from 'helmet';
import { requestId } from './middleware/requestId.js';
import { requestLog } from './middleware/requestLog.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { healthRoutes } from './modules/health/routes.js';
import { restaurantRoutes } from './modules/restaurants/routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(requestId);
  app.use(requestLog);

  app.use('/health', healthRoutes);
  app.use('/api/restaurants', restaurantRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
