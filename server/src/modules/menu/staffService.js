import { withTransaction } from '../../db/pool.js';
import * as repository from './staffRepository.js';
import { AppError } from '../../lib/AppError.js';
import { invalidate, menuKey, restaurantKey } from '../../lib/cache.js';

function asConflict(err, code, message) {
  if (err.code === 'ER_DUP_ENTRY') {
    throw new AppError(409, code, message);
  }
  throw err;
}

async function invalidateFor(restaurantId) {
  const slug = await repository.findRestaurantSlug(restaurantId);

  await invalidate([menuKey(restaurantId), ...(slug ? [restaurantKey(slug)] : [])]);
}

async function requireCategory(restaurantId, categoryId) {
  const category = await repository.findCategory(restaurantId, categoryId);
  if (!category) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', `No category ${categoryId} in this restaurant`);
  }
  return category;
}

async function requireItem(restaurantId, itemId) {
  const item = await repository.findItem(restaurantId, itemId);
  if (!item) {
    throw new AppError(404, 'MENU_ITEM_NOT_FOUND', `No menu item ${itemId} in this restaurant`);
  }
  return item;
}

async function requireKnownAllergens(slugs) {
  if (slugs.length === 0) return;

  const found = await repository.countAllergens(slugs);
  if (found !== new Set(slugs).size) {
    throw new AppError(400, 'UNKNOWN_ALLERGEN', 'One or more allergen slugs are not recognised');
  }
}

export async function createCategory(restaurantId, input) {
  const id = await withTransaction((connection) =>
    repository.insertCategory(connection, restaurantId, input),
  ).catch((err) => asConflict(err, 'CATEGORY_EXISTS', 'A category with that name already exists'));

  await invalidateFor(restaurantId);

  return { id, ...input };
}

export async function updateCategory(restaurantId, categoryId, input) {
  await requireCategory(restaurantId, categoryId);

  await withTransaction((connection) =>
    repository.updateCategory(connection, restaurantId, categoryId, input),
  ).catch((err) => asConflict(err, 'CATEGORY_EXISTS', 'A category with that name already exists'));

  await invalidateFor(restaurantId);

  return { id: categoryId, ...input };
}

export async function deleteCategory(restaurantId, categoryId) {
  await requireCategory(restaurantId, categoryId);

  await withTransaction(async (connection) => {
    await repository.deleteCategory(connection, restaurantId, categoryId);
    await repository.refreshSearchText(connection, restaurantId);
  });

  await invalidateFor(restaurantId);
}

export async function createItem(restaurantId, input) {
  await requireCategory(restaurantId, input.categoryId);
  await requireKnownAllergens(input.allergens);

  const id = await withTransaction(async (connection) => {
    const itemId = await repository.insertItem(connection, input.categoryId, input);
    await repository.replaceItemAllergens(connection, itemId, input.allergens);
    await repository.refreshSearchText(connection, restaurantId);
    return itemId;
  });

  await invalidateFor(restaurantId);

  return repository.findItem(restaurantId, id);
}

export async function updateItem(restaurantId, itemId, input) {
  await requireItem(restaurantId, itemId);
  await requireCategory(restaurantId, input.categoryId);
  await requireKnownAllergens(input.allergens);

  await withTransaction(async (connection) => {
    await repository.updateItem(connection, restaurantId, itemId, input);
    await repository.replaceItemAllergens(connection, itemId, input.allergens);
    await repository.refreshSearchText(connection, restaurantId);
  });

  await invalidateFor(restaurantId);

  return repository.findItem(restaurantId, itemId);
}

export async function setItemAvailability(restaurantId, itemId, isAvailable) {
  await requireItem(restaurantId, itemId);

  await withTransaction(async (connection) => {
    await repository.setItemAvailability(connection, restaurantId, itemId, isAvailable);
    await repository.refreshSearchText(connection, restaurantId);
  });

  await invalidateFor(restaurantId);

  return repository.findItem(restaurantId, itemId);
}

export async function deleteItem(restaurantId, itemId) {
  await requireItem(restaurantId, itemId);

  await withTransaction(async (connection) => {
    await repository.softDeleteItem(connection, restaurantId, itemId);
    await repository.refreshSearchText(connection, restaurantId);
  });

  await invalidateFor(restaurantId);
}

export async function listModifierGroups(restaurantId) {
  return { data: await repository.listModifierGroups(restaurantId) };
}

export async function createModifierGroup(restaurantId, input) {
  const id = await withTransaction(async (connection) => {
    const groupId = await repository.insertModifierGroup(connection, restaurantId, input);
    await repository.replaceModifiers(connection, groupId, input.modifiers);
    return groupId;
  }).catch((err) =>
    asConflict(err, 'MODIFIER_GROUP_EXISTS', 'A modifier group with that name already exists'),
  );

  await invalidateFor(restaurantId);

  return { id, ...input };
}

export async function updateModifierGroup(restaurantId, groupId, input) {
  const updated = await withTransaction(async (connection) => {
    const affected = await repository.updateModifierGroup(connection, restaurantId, groupId, input);
    if (affected === 0) return false;

    await repository.replaceModifiers(connection, groupId, input.modifiers);
    return true;
  }).catch((err) =>
    asConflict(err, 'MODIFIER_GROUP_EXISTS', 'A modifier group with that name already exists'),
  );

  if (!updated) {
    throw new AppError(404, 'MODIFIER_GROUP_NOT_FOUND', `No modifier group ${groupId} here`);
  }

  await invalidateFor(restaurantId);

  return { id: groupId, ...input };
}

export async function deleteModifierGroup(restaurantId, groupId) {
  const affected = await withTransaction((connection) =>
    repository.deleteModifierGroup(connection, restaurantId, groupId),
  );

  if (affected === 0) {
    throw new AppError(404, 'MODIFIER_GROUP_NOT_FOUND', `No modifier group ${groupId} here`);
  }

  await invalidateFor(restaurantId);
}
