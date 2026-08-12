import * as service from './staffService.js';
import { assembleMenu } from './service.js';

export async function getMenu(req, res) {
  res.json(await assembleMenu(req.staff.restaurantId));
}

export async function createCategory(req, res) {
  res.status(201).json(await service.createCategory(req.staff.restaurantId, req.validated.body));
}

export async function updateCategory(req, res) {
  res.json(
    await service.updateCategory(req.staff.restaurantId, req.validated.params.id, req.validated.body),
  );
}

export async function deleteCategory(req, res) {
  await service.deleteCategory(req.staff.restaurantId, req.validated.params.id);
  res.status(204).end();
}

export async function createItem(req, res) {
  res.status(201).json(await service.createItem(req.staff.restaurantId, req.validated.body));
}

export async function updateItem(req, res) {
  res.json(
    await service.updateItem(req.staff.restaurantId, req.validated.params.id, req.validated.body),
  );
}

export async function setItemAvailability(req, res) {
  res.json(
    await service.setItemAvailability(
      req.staff.restaurantId,
      req.validated.params.id,
      req.validated.body.isAvailable,
    ),
  );
}

export async function deleteItem(req, res) {
  await service.deleteItem(req.staff.restaurantId, req.validated.params.id);
  res.status(204).end();
}

export async function listModifierGroups(req, res) {
  res.json(await service.listModifierGroups(req.staff.restaurantId));
}

export async function createModifierGroup(req, res) {
  res
    .status(201)
    .json(await service.createModifierGroup(req.staff.restaurantId, req.validated.body));
}

export async function updateModifierGroup(req, res) {
  res.json(
    await service.updateModifierGroup(
      req.staff.restaurantId,
      req.validated.params.id,
      req.validated.body,
    ),
  );
}

export async function deleteModifierGroup(req, res) {
  await service.deleteModifierGroup(req.staff.restaurantId, req.validated.params.id);
  res.status(204).end();
}
