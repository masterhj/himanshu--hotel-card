import * as service from './service.js';

export async function resolveQrToken(req, res) {
  res.json(await service.resolveQrToken(req.validated.params.qrToken));
}

export async function getSession(req, res) {
  res.json(await service.getSession(req.validated.params.id));
}

export async function openSession(req, res) {
  res
    .status(201)
    .json(await service.openSession(req.staff.restaurantId, req.validated.body.tableId));
}

export async function closeSession(req, res) {
  res.json(await service.closeSession(req.staff.restaurantId, req.validated.params.id));
}
