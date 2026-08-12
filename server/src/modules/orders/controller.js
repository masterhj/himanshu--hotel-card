import * as service from './service.js';

export async function createOrder(req, res) {
  const { order, created } = await service.createOrder({
    sessionId: req.validated.params.sessionId,
    idempotencyKey: req.validated.headers['idempotency-key'],
    items: req.validated.body.items,
  });

  res.status(created ? 201 : 200).json(order);
}

export async function listSessionOrders(req, res) {
  res.json(await service.listSessionOrders(req.validated.params.sessionId));
}

export async function cancelOrder(req, res) {
  res.json(await service.cancelByGuest(req.validated.params.sessionId, req.validated.params.orderId));
}

export async function getBill(req, res) {
  res.json(await service.getBill(req.validated.params.sessionId));
}

export async function getBoard(req, res) {
  res.json(await service.getBoard(req.staff.restaurantId));
}

export async function transitionOrder(req, res) {
  res.json(
    await service.transitionByStaff(req.staff.restaurantId, req.validated.params.id, {
      to: req.validated.body.to,
      role: req.staff.role,
      reason: req.validated.body.reason,
    }),
  );
}
