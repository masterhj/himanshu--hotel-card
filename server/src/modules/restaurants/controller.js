import * as service from './service.js';

export async function listRestaurants(req, res) {
  const { limit, cursor, q, cuisine, veg, priceBand } = req.validated.query;

  res.json(
    await service.listRestaurants({
      limit,
      cursor,
      search: q,
      cuisine,
      vegOnly: veg,
      priceBands: priceBand,
    }),
  );
}

export async function getRestaurant(req, res) {
  res.json(await service.getRestaurant(req.validated.params.slug));
}

export async function listCuisines(_req, res) {
  res.json(await service.listCuisines());
}
