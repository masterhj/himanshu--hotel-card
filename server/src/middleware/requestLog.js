import { logger } from '../lib/logger.js';

export function requestLog(req, res, next) {
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const line = {
      requestId: req.id,
      method: req.method,
      path: req.route ? req.baseUrl + req.route.path : req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
    };

    if (res.statusCode >= 500) {
      logger.error(line, 'request failed');
    } else {
      logger.info(line, 'request');
    }
  });

  next();
}
