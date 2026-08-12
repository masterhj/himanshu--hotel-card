import { AppError } from '../lib/AppError.js';

const PRICE_KEY = /price|paise|amount|total|subtotal|tax|discount/i;

function findPriceKey(value) {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findPriceKey(entry);
      if (found) return found;
    }
    return null;
  }

  if (value === null || typeof value !== 'object') return null;

  for (const [key, nested] of Object.entries(value)) {
    if (PRICE_KEY.test(key)) return key;

    const found = findPriceKey(nested);
    if (found) return found;
  }

  return null;
}

export function rejectPriceFields(req, _res, next) {
  const offending = findPriceKey(req.body);

  if (offending) {
    return next(
      new AppError(
        400,
        'PRICE_NOT_ACCEPTED',
        `Prices are read from the menu, not the request. Remove "${offending}".`,
      ),
    );
  }

  next();
}
