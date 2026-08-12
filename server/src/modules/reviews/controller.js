import * as service from './service.js';

export async function listForRestaurant(req, res) {
  const { limit, before } = req.validated.query;
  res.json(await service.listForRestaurant(req.validated.params.slug, { limit, before }));
}

export async function getSessionReview(req, res) {
  res.json(await service.getSessionReview(req.validated.params.sessionId));
}

export async function createReview(req, res) {
  res
    .status(201)
    .json(await service.createReview(req.validated.params.sessionId, req.validated.body));
}
