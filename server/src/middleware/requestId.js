import crypto from 'node:crypto';

const MAX_FORWARDED_LENGTH = 200;

export function requestId(req, res, next) {
  const forwarded = req.get('X-Request-Id');
  const id =
    forwarded && forwarded.length <= MAX_FORWARDED_LENGTH ? forwarded : crypto.randomUUID();

  req.id = id;
  res.set('X-Request-Id', id);
  next();
}
