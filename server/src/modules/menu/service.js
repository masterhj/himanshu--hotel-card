import * as repository from './repository.js';
import { AppError } from '../../lib/AppError.js';
import { MENU_TTL_SECONDS, menuKey, readThrough } from '../../lib/cache.js';

function attachModifierGroups(itemById, rows) {
  for (const row of rows) {
    const item = itemById.get(row.menuItemId);
    let group = item.modifierGroups.find((candidate) => candidate.id === row.groupId);

    if (!group) {
      group = {
        id: row.groupId,
        name: row.groupName,
        minSelect: row.minSelect,
        maxSelect: row.maxSelect,
        modifiers: [],
      };
      item.modifierGroups.push(group);
    }

    if (row.modifierId !== null) {
      group.modifiers.push({
        id: row.modifierId,
        name: row.modifierName,
        priceDeltaPaise: row.priceDeltaPaise,
      });
    }
  }
}

export async function getMenu(slug) {
  const restaurantId = await repository.findRestaurantIdBySlug(slug);
  if (!restaurantId) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `No restaurant with slug ${slug}`);
  }

  return readThrough(menuKey(restaurantId), MENU_TTL_SECONDS, () => assembleMenu(restaurantId));
}

export async function assembleMenu(restaurantId) {
  const categories = await repository.findCategories(restaurantId);
  const items = await repository.findItems(categories.map((category) => category.id));
  const itemIds = items.map((item) => item.id);

  const [allergens, modifierRows] = await Promise.all([
    repository.findAllergensFor(itemIds),
    repository.findModifierGroupsFor(itemIds),
  ]);

  const itemById = new Map(items.map((item) => [item.id, item]));
  for (const allergen of allergens) {
    itemById.get(allergen.menuItemId).allergens.push({
      name: allergen.name,
      slug: allergen.slug,
    });
  }

  attachModifierGroups(itemById, modifierRows);

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  for (const item of items) {
    categoryById.get(item.categoryId).items.push(item);
  }

  return { categories };
}
