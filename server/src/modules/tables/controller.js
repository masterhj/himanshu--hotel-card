import * as service from './service.js';

export async function listTables(req, res) {
  res.json(await service.listTables(req.staff.restaurantId));
}

export async function createTable(req, res) {
  res.status(201).json(await service.createTable(req.staff.restaurantId, req.validated.body));
}

export async function updateTable(req, res) {
  res.json(
    await service.updateTable(req.staff.restaurantId, req.validated.params.id, req.validated.body),
  );
}

export async function deleteTable(req, res) {
  await service.deleteTable(req.staff.restaurantId, req.validated.params.id);
  res.status(204).end();
}

export async function rotateQrToken(req, res) {
  res.json(await service.rotateQrToken(req.staff.restaurantId, req.validated.params.id));
}
