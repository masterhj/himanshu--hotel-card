import * as service from './service.js';

export async function listRestaurants(req, res) {
  const { limit, cursor } = req.validated.query;
  const result = await service.listRestaurants({ limit, cursor });
  res.json(result);
}
