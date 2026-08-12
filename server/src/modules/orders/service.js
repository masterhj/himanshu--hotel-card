import { withTransaction } from '../../db/pool.js';
import * as repository from './repository.js';
import * as cartRepository from './cartRepository.js';
import { priceOrder, splitTax } from './pricing.js';
import { allowedTransitions, canTransition, edgeExists, requiresReason } from './statusMachine.js';
import { AppError } from '../../lib/AppError.js';
import { currentDayBounds, median } from '../../lib/restaurantDay.js';
import { emitToRestaurant, emitToSession } from '../../realtime/socket.js';
import { ORDER_PLACED, ORDER_UPDATED } from '../../realtime/events.js';
import { env } from '../../config/env.js';

const BILLABLE = new Set(['placed', 'accepted', 'preparing', 'ready', 'served']);

async function priceCart(connection, restaurantId, items) {
  const itemIds = [...new Set(items.map((item) => item.menuItemId))];
  const modifierIds = [...new Set(items.flatMap((item) => item.modifierIds))];

  const menuItems = await cartRepository.findMenuItems(connection, restaurantId, itemIds);
  const menuItemById = new Map(menuItems.map((item) => [item.id, item]));

  for (const id of itemIds) {
    const item = menuItemById.get(id);
    if (!item) {
      throw new AppError(404, 'MENU_ITEM_NOT_FOUND', `Menu item ${id} is not on this menu`);
    }
    if (!item.isAvailable) {
      throw new AppError(409, 'MENU_ITEM_UNAVAILABLE', `${item.name} is not available right now`);
    }
  }

  const modifiers = modifierIds.length
    ? await cartRepository.findModifiers(connection, restaurantId, modifierIds)
    : [];
  const modifierById = new Map(modifiers.map((modifier) => [modifier.id, modifier]));

  for (const id of modifierIds) {
    if (!modifierById.has(id)) {
      throw new AppError(404, 'MODIFIER_NOT_FOUND', `Modifier ${id} is not on this menu`);
    }
  }

  const links = await cartRepository.findItemModifierGroups(connection, itemIds);
  const groupsByItem = new Map(itemIds.map((id) => [id, []]));
  for (const link of links) {
    groupsByItem.get(link.menuItemId).push(link);
  }

  return items.map((line) => {
    const item = menuItemById.get(line.menuItemId);
    const chosen = line.modifierIds.map((id) => modifierById.get(id));
    const groups = groupsByItem.get(line.menuItemId);
    const allowedGroupIds = new Set(groups.map((group) => group.groupId));

    for (const modifier of chosen) {
      if (!allowedGroupIds.has(modifier.groupId)) {
        throw new AppError(
          400,
          'MODIFIER_NOT_ON_ITEM',
          `${modifier.name} is not offered with ${item.name}`,
        );
      }
    }

    for (const group of groups) {
      const picked = chosen.filter((modifier) => modifier.groupId === group.groupId).length;
      if (picked < group.minSelect || picked > group.maxSelect) {
        throw new AppError(
          400,
          'MODIFIER_SELECTION_INVALID',
          `${item.name} needs between ${group.minSelect} and ${group.maxSelect} from ${group.name}`,
        );
      }
    }

    const delta = chosen.reduce((sum, modifier) => sum + modifier.priceDeltaPaise, 0);
    if (item.pricePaise + delta < 0) {
      throw new AppError(
        400,
        'MODIFIER_SELECTION_INVALID',
        `Those modifiers would price ${item.name} below zero`,
      );
    }

    return {
      menuItemId: item.id,
      itemName: item.name,
      quantity: line.quantity,
      unitPricePaise: item.pricePaise,
      note: line.note ?? null,
      modifiers: chosen.map((modifier) => ({
        id: modifier.id,
        name: modifier.name,
        priceDeltaPaise: modifier.priceDeltaPaise,
      })),
    };
  });
}

export async function createOrder({ sessionId, idempotencyKey, items }) {
  let created = false;

  const order = await withTransaction(async (connection) => {
    const session = await repository.findSessionForUpdate(connection, sessionId);
    if (!session) {
      throw new AppError(404, 'SESSION_NOT_FOUND', `No session ${sessionId}`);
    }
    if (session.closedAt) {
      throw new AppError(409, 'SESSION_CLOSED', 'This session has already been closed');
    }

    const existingId = await repository.findIdByIdempotencyKey(
      connection,
      session.restaurantId,
      idempotencyKey,
    );
    if (existingId) {
      return repository.findOrderById(existingId, connection);
    }

    const lines = await priceCart(connection, session.restaurantId, items);
    const totals = priceOrder(lines, env.TAX_RATE_BPS);

    const orderId = await repository.insertOrder(connection, {
      restaurantId: session.restaurantId,
      sessionId: session.id,
      subtotalPaise: totals.subtotalPaise,
      taxPaise: totals.taxPaise,
      taxRateBps: env.TAX_RATE_BPS,
      totalPaise: totals.totalPaise,
      idempotencyKey,
    });

    await repository.insertOrderLines(connection, orderId, lines);
    created = true;

    return repository.findOrderById(orderId, connection);
  }).catch(async (err) => {
    if (err.code !== 'ER_DUP_ENTRY') throw err;

    const existingId = await repository.findIdBySessionAndKey(sessionId, idempotencyKey);
    if (!existingId) throw err;

    return repository.findOrderById(existingId);
  });

  if (created) {
    emitToRestaurant(order.restaurantId, ORDER_PLACED, order);
    emitToSession(order.sessionId, ORDER_PLACED, order);
  }

  return { order, created };
}

async function runTransition(locate, { to, role, reason }) {
  const outcome = await withTransaction(async (connection) => {
    const current = await locate(connection);
    if (!current) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'No such order here');
    }

    if (current.status === to) {
      return { order: await repository.findOrderById(current.id, connection), changed: false };
    }

    if (!edgeExists(current.status, to)) {
      throw new AppError(
        409,
        'ORDER_TRANSITION_INVALID',
        `An order cannot move from ${current.status} to ${to}`,
        { from: current.status, to, allowed: allowedTransitions(current.status) },
      );
    }

    if (!canTransition(current.status, to, role)) {
      throw new AppError(403, 'FORBIDDEN', `A ${role} cannot move an order to ${to}`);
    }

    if (requiresReason(to, role) && !reason) {
      throw new AppError(400, 'REASON_REQUIRED', `Moving an order to ${to} requires a reason`);
    }

    await repository.applyTransition(connection, current.id, to, reason);

    return { order: await repository.findOrderById(current.id, connection), changed: true };
  });

  if (outcome.changed) {
    emitToRestaurant(outcome.order.restaurantId, ORDER_UPDATED, outcome.order);
    emitToSession(outcome.order.sessionId, ORDER_UPDATED, outcome.order);
  }

  return outcome.order;
}

export async function transitionByStaff(restaurantId, orderId, { to, role, reason }) {
  return runTransition(
    (connection) => repository.findOrderForUpdate(connection, restaurantId, orderId),
    { to, role, reason },
  );
}

export async function cancelByGuest(sessionId, orderId) {
  return runTransition(
    (connection) => repository.findSessionOrderForUpdate(connection, sessionId, orderId),
    { to: 'cancelled', role: 'guest' },
  );
}

export async function listSessionOrders(sessionId) {
  return { data: await repository.findOrdersBySession(sessionId) };
}

export async function getBill(sessionId) {
  const orders = await repository.findOrdersBySession(sessionId);
  const billable = orders.filter((order) => BILLABLE.has(order.status));

  const subtotalPaise = billable.reduce((sum, order) => sum + order.subtotalPaise, 0);
  const taxPaise = billable.reduce((sum, order) => sum + order.taxPaise, 0);
  const { cgstPaise, sgstPaise } = splitTax(taxPaise);

  return {
    sessionId,
    orders: billable,
    subtotalPaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
    totalPaise: subtotalPaise + taxPaise,
  };
}

export async function getBoard(restaurantId) {
  const timezone = await repository.findRestaurantTimezone(restaurantId);
  const { from, to } = currentDayBounds(timezone);

  const [orders, stats] = await Promise.all([
    repository.findOpenOrders(restaurantId),
    repository.findServiceStats(restaurantId, from, to),
  ]);

  const byTable = new Map();
  for (const order of orders) {
    if (!byTable.has(order.tableLabel)) {
      byTable.set(order.tableLabel, { tableLabel: order.tableLabel, orders: [] });
    }
    byTable.get(order.tableLabel).orders.push(order);
  }

  const medianPrepSeconds = median(stats.prepSeconds);

  return {
    tables: [...byTable.values()].sort((a, b) => a.tableLabel.localeCompare(b.tableLabel)),
    today: {
      revenuePaise: stats.revenuePaise,
      orderCount: stats.orderCount,
      medianPrepMinutes: medianPrepSeconds === null ? null : Math.round(medianPrepSeconds / 60),
    },
  };
}
