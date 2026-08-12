import { AppError } from '../lib/AppError.js';
import { logger } from '../lib/logger.js';
import { isProduction } from '../config/env.js';

export function notFound(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    logger.warn({ requestId: req.id, code: err.code, status: err.statusCode }, err.message);
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  }

  logger.error({ requestId: req.id, err }, 'unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: isProduction ? 'Internal server error' : err.message,
    },
  });
}
