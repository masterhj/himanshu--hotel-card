import { pool } from '../../db/pool.js';
import { timestampColumn } from './statusMachine.js';

function mapOrder(row) {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    sessionId: row.session_id,
    tableLabel: row.table_label,
    status: row.status,
    subtotalPaise: row.subtotal_paise,
    taxPaise: row.tax_paise,
    taxRateBps: row.tax_rate_bps,
    totalPaise: row.total_paise,
    placedAt: row.placed_at,
    acceptedAt: row.accepted_at,
    preparingAt: row.preparing_at,
    readyAt: row.ready_at,
    servedAt: row.served_at,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    items: [],
  };
}

const ORDER_COLUMNS = `
  o.id, o.restaurant_id, o.session_id, o.status, o.subtotal_paise, o.tax_paise,
  o.tax_rate_bps, o.total_paise, o.placed_at, o.accepted_at, o.preparing_at,
  o.ready_at, o.served_at, o.cancelled_at, o.cancellation_reason, t.label AS table_label
`;

export async function findSessionForUpdate(connection, sessionId) {
  const [rows] = await connection.query(
    `SELECT s.id, s.table_id, s.closed_at, t.restaurant_id, t.label
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
      WHERE s.id = ?
      FOR UPDATE`,
    [sessionId],
  );

  if (rows.length === 0) return null;

  return {
    id: rows[0].id,
    tableId: rows[0].table_id,
    closedAt: rows[0].closed_at,
    restaurantId: rows[0].restaurant_id,
    tableLabel: rows[0].label,
  };
}

export async function findIdByIdempotencyKey(connection, restaurantId, idempotencyKey) {
  const [rows] = await connection.query(
    'SELECT id FROM orders WHERE restaurant_id = ? AND idempotency_key = ?',
    [restaurantId, idempotencyKey],
  );

  return rows.length ? rows[0].id : null;
}

export async function findIdBySessionAndKey(sessionId, idempotencyKey) {
  const [rows] = await pool.query(
    'SELECT id FROM orders WHERE session_id = ? AND idempotency_key = ?',
    [sessionId, idempotencyKey],
  );

  return rows.length ? rows[0].id : null;
}

export async function findRestaurantTimezone(restaurantId) {
  const [rows] = await pool.query('SELECT timezone FROM restaurants WHERE id = ?', [restaurantId]);
  return rows.length ? rows[0].timezone : 'Asia/Kolkata';
}

export async function insertOrder(connection, order) {
  const [result] = await connection.query(
    `INSERT INTO orders
       (restaurant_id, session_id, subtotal_paise, tax_paise, tax_rate_bps, total_paise, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      order.restaurantId,
      order.sessionId,
      order.subtotalPaise,
      order.taxPaise,
      order.taxRateBps,
      order.totalPaise,
      order.idempotencyKey,
    ],
  );

  return result.insertId;
}

export async function insertOrderLines(connection, orderId, lines) {
  for (const line of lines) {
    const [result] = await connection.query(
      `INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price_paise, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [orderId, line.menuItemId, line.itemName, line.quantity, line.unitPricePaise, line.note],
    );

    if (line.modifiers.length === 0) continue;

    await connection.query(
      `INSERT INTO order_item_modifiers (order_item_id, modifier_id, modifier_name, price_delta_paise)
       VALUES ?`,
      [line.modifiers.map((m) => [result.insertId, m.id, m.name, m.priceDeltaPaise])],
    );
  }
}

async function attachLines(runner, orders) {
  if (orders.length === 0) return orders;

  const orderIds = orders.map((order) => order.id);
  const byId = new Map(orders.map((order) => [order.id, order]));

  const [itemRows] = await runner.query(
    `SELECT id, order_id, menu_item_id, item_name, quantity, unit_price_paise, note
       FROM order_items
      WHERE order_id IN (?)
      ORDER BY id`,
    [orderIds],
  );

  const itemById = new Map();
  for (const row of itemRows) {
    const item = {
      id: row.id,
      menuItemId: row.menu_item_id,
      itemName: row.item_name,
      quantity: row.quantity,
      unitPricePaise: row.unit_price_paise,
      note: row.note,
      modifiers: [],
    };
    itemById.set(row.id, item);
    byId.get(row.order_id).items.push(item);
  }

  if (itemById.size > 0) {
    const [modifierRows] = await runner.query(
      `SELECT order_item_id, modifier_id, modifier_name, price_delta_paise
         FROM order_item_modifiers
        WHERE order_item_id IN (?)
        ORDER BY id`,
      [[...itemById.keys()]],
    );

    for (const row of modifierRows) {
      itemById.get(row.order_item_id).modifiers.push({
        modifierId: row.modifier_id,
        name: row.modifier_name,
        priceDeltaPaise: row.price_delta_paise,
      });
    }
  }

  return orders;
}

export async function findOrderById(orderId, runner = pool) {
  const [rows] = await runner.query(
    `SELECT ${ORDER_COLUMNS}
       FROM orders o
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
      WHERE o.id = ?`,
    [orderId],
  );

  if (rows.length === 0) return null;

  const [order] = await attachLines(runner, [mapOrder(rows[0])]);
  return order;
}

export async function findOrdersBySession(sessionId) {
  const [rows] = await pool.query(
    `SELECT ${ORDER_COLUMNS}
       FROM orders o
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
      WHERE o.session_id = ?
      ORDER BY o.placed_at, o.id`,
    [sessionId],
  );

  return attachLines(pool, rows.map(mapOrder));
}

export async function findOpenOrders(restaurantId) {
  const [rows] = await pool.query(
    `SELECT ${ORDER_COLUMNS}
       FROM orders o
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
      WHERE o.restaurant_id = ? AND o.is_open = 1
      ORDER BY o.placed_at, o.id`,
    [restaurantId],
  );

  return attachLines(pool, rows.map(mapOrder));
}

export async function findOrderForUpdate(connection, restaurantId, orderId) {
  const [rows] = await connection.query(
    'SELECT id, restaurant_id, session_id, status FROM orders WHERE restaurant_id = ? AND id = ? FOR UPDATE',
    [restaurantId, orderId],
  );

  return rows.length
    ? { id: rows[0].id, restaurantId: rows[0].restaurant_id, sessionId: rows[0].session_id, status: rows[0].status }
    : null;
}

export async function findSessionOrderForUpdate(connection, sessionId, orderId) {
  const [rows] = await connection.query(
    'SELECT id, restaurant_id, session_id, status FROM orders WHERE session_id = ? AND id = ? FOR UPDATE',
    [sessionId, orderId],
  );

  return rows.length
    ? { id: rows[0].id, restaurantId: rows[0].restaurant_id, sessionId: rows[0].session_id, status: rows[0].status }
    : null;
}

export async function applyTransition(connection, orderId, to, reason) {
  const column = timestampColumn(to);

  await connection.query(
    `UPDATE orders
        SET status = ?, ${column} = CURRENT_TIMESTAMP, cancellation_reason = COALESCE(?, cancellation_reason)
      WHERE id = ?`,
    [to, reason ?? null, orderId],
  );
}

export async function countLiveOrders(connection, sessionId) {
  const [rows] = await connection.query(
    'SELECT COUNT(*) AS live FROM orders WHERE session_id = ? AND is_open = 1',
    [sessionId],
  );

  return Number(rows[0].live);
}

export async function findServiceStats(restaurantId, fromUtc, toUtc) {
  const [[totals]] = await pool.query(
    `SELECT COUNT(*) AS order_count, COALESCE(SUM(total_paise), 0) AS revenue_paise
       FROM orders
      WHERE restaurant_id = ? AND status = 'served' AND placed_at >= ? AND placed_at < ?`,
    [restaurantId, fromUtc, toUtc],
  );

  const [durations] = await pool.query(
    `SELECT TIMESTAMPDIFF(SECOND, accepted_at, ready_at) AS prep_seconds
       FROM orders
      WHERE restaurant_id = ? AND accepted_at IS NOT NULL AND ready_at IS NOT NULL
        AND placed_at >= ? AND placed_at < ?`,
    [restaurantId, fromUtc, toUtc],
  );

  return {
    orderCount: Number(totals.order_count),
    revenuePaise: Number(totals.revenue_paise),
    prepSeconds: durations.map((row) => Number(row.prep_seconds)),
  };
}
