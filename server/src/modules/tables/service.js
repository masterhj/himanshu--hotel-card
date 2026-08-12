import * as repository from './repository.js';
import { AppError } from '../../lib/AppError.js';
import { generateQrToken } from '../../lib/tokens.js';

function asConflict(err) {
  if (err.code === 'ER_DUP_ENTRY') {
    throw new AppError(409, 'TABLE_LABEL_EXISTS', 'A table with that label already exists');
  }
  throw err;
}

async function requireTable(restaurantId, tableId) {
  const table = await repository.findById(restaurantId, tableId);
  if (!table) {
    throw new AppError(404, 'TABLE_NOT_FOUND', `No table ${tableId} in this restaurant`);
  }
  return table;
}

export async function listTables(restaurantId) {
  return { data: await repository.findAll(restaurantId) };
}

export async function createTable(restaurantId, { label, seats }) {
  const qrToken = generateQrToken();
  const id = await repository
    .insert(restaurantId, { label, seats, qrToken })
    .catch(asConflict);

  return { id, label, seats, qrToken, status: 'free' };
}

export async function updateTable(restaurantId, tableId, { label, seats }) {
  const table = await requireTable(restaurantId, tableId);

  await repository.update(restaurantId, tableId, { label, seats }).catch(asConflict);

  return { ...table, label, seats };
}

export async function deleteTable(restaurantId, tableId) {
  await requireTable(restaurantId, tableId);

  await repository.remove(restaurantId, tableId).catch((err) => {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      throw new AppError(
        409,
        'TABLE_HAS_HISTORY',
        'This table has dining sessions recorded against it and cannot be deleted',
      );
    }
    throw err;
  });
}

export async function rotateQrToken(restaurantId, tableId) {
  const table = await requireTable(restaurantId, tableId);
  const qrToken = generateQrToken();

  await repository.rotateQrToken(restaurantId, tableId, qrToken);

  return { ...table, qrToken };
}
