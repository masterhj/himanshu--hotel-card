import { AppError } from '../lib/AppError.js';
import { verifyAccessToken } from '../lib/tokens.js';

export function authenticate(req, _res, next) {
  const [scheme, token] = (req.get('Authorization') ?? '').split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Provide a bearer access token'));
  }

  try {
    const claims = verifyAccessToken(token);
    req.staff = {
      id: Number(claims.sub),
      restaurantId: claims.restaurantId,
      role: claims.role,
    };
    next();
  } catch {
    next(new AppError(401, 'INVALID_TOKEN', 'Access token is invalid or expired'));
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.staff.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', `This action is limited to ${roles.join(' or ')}`),
      );
    }
    next();
  };
}
