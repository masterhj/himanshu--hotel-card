import { AppError } from '../lib/AppError.js';

const SOURCES = ['body', 'query', 'params', 'headers'];

export function validate(schemas) {
  return (req, _res, next) => {
    req.validated = {};

    for (const source of SOURCES) {
      const schema = schemas[source];
      if (!schema) continue;

      const result = schema.safeParse(req[source]);
      if (!result.success) {
        const details = result.error.issues.map((issue) => ({
          field: [source, ...issue.path].join('.'),
          message: issue.message,
        }));
        return next(new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details));
      }

      req.validated[source] = result.data;
    }

    next();
  };
}
