import { withTransaction } from '../../db/pool.js';
import * as repository from './repository.js';
import { AppError } from '../../lib/AppError.js';
import { emitToSession } from '../../realtime/socket.js';
import { SESSION_CLOSED } from '../../realtime/events.js';

export async function resolveQrToken(qrToken) {
  const resolved = await repository.resolveQrToken(qrToken);
  if (!resolved) {
    throw new AppError(404, 'TABLE_NOT_FOUND', 'That QR code does not match a table');
  }

  return resolved;
}

export async function getSession(sessionId) {
  const session = await repository.findById(sessionId);
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', `No session ${sessionId}`);
  }

  return session;
}

export async function openSession(restaurantId, tableId) {
  const table = await repository.findTable(restaurantId, tableId);
  if (!table) {
    throw new AppError(404, 'TABLE_NOT_FOUND', `No table ${tableId} in this restaurant`);
  }

  const sessionId = await withTransaction(async (connection) => {
    const id = await repository.insertSession(connection, tableId);
    await repository.setTableStatus(connection, restaurantId, tableId, 'occupied');
    return id;
  }).catch((err) => {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'SESSION_ALREADY_OPEN', `Table ${table.label} already has an open session`);
    }
    throw err;
  });

  return repository.findById(sessionId);
}

export async function closeSession(restaurantId, sessionId) {
  const session = await repository.findStaffSession(restaurantId, sessionId);
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', `No session ${sessionId} in this restaurant`);
  }
  if (session.closedAt) {
    throw new AppError(409, 'SESSION_CLOSED', 'This session is already closed');
  }

  await withTransaction(async (connection) => {
    const live = await repository.countLiveOrders(connection, sessionId);
    if (live > 0) {
      throw new AppError(
        409,
        'SESSION_HAS_LIVE_ORDERS',
        `${live} order${live === 1 ? '' : 's'} on this session ${live === 1 ? 'is' : 'are'} still in progress`,
      );
    }

    await repository.closeSession(connection, sessionId);
    await repository.setTableStatus(connection, restaurantId, session.tableId, 'free');
  });

  const closed = await repository.findById(sessionId);
  emitToSession(sessionId, SESSION_CLOSED, closed);

  return closed;
}
