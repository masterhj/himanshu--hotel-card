import { pool } from '../../db/pool.js';

export async function findRestaurantIdBySlug(slug) {
  const [rows] = await pool.query(
    'SELECT id FROM restaurants WHERE slug = ? AND is_active = 1',
    [slug],
  );

  return rows.length ? rows[0].id : null;
}

export async function findCategories(restaurantId) {
  const [rows] = await pool.query(
    `SELECT id, name, sort_order
       FROM categories
      WHERE restaurant_id = ?
      ORDER BY sort_order, name`,
    [restaurantId],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    items: [],
  }));
}

export async function findItems(categoryIds) {
  if (categoryIds.length === 0) return [];

  const [rows] = await pool.query(
    `SELECT id, category_id, name, description, price_paise, image_key,
            is_veg, spice_level, prep_minutes, is_available, sort_order
       FROM menu_items
      WHERE category_id IN (?) AND deleted_at IS NULL
      ORDER BY sort_order, name`,
    [categoryIds],
  );

  return rows.map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    pricePaise: row.price_paise,
    imageKey: row.image_key,
    isVeg: Boolean(row.is_veg),
    spiceLevel: row.spice_level,
    prepMinutes: row.prep_minutes,
    isAvailable: Boolean(row.is_available),
    allergens: [],
    modifierGroups: [],
  }));
}

export async function findAllergensFor(itemIds) {
  if (itemIds.length === 0) return [];

  const [rows] = await pool.query(
    `SELECT mia.menu_item_id, a.name, a.slug
       FROM menu_item_allergens mia
       JOIN allergens a ON a.id = mia.allergen_id
      WHERE mia.menu_item_id IN (?)
      ORDER BY a.name`,
    [itemIds],
  );

  return rows.map((row) => ({
    menuItemId: row.menu_item_id,
    name: row.name,
    slug: row.slug,
  }));
}

export async function findModifierGroupsFor(itemIds) {
  if (itemIds.length === 0) return [];

  const [rows] = await pool.query(
    `SELECT mimg.menu_item_id, g.id AS group_id, g.name AS group_name,
            g.min_select, g.max_select, mimg.sort_order AS group_sort_order,
            m.id AS modifier_id, m.name AS modifier_name, m.price_delta_paise
       FROM menu_item_modifier_groups mimg
       JOIN modifier_groups g ON g.id = mimg.group_id
       LEFT JOIN modifiers m ON m.group_id = g.id
      WHERE mimg.menu_item_id IN (?)
      ORDER BY mimg.menu_item_id, mimg.sort_order, m.sort_order`,
    [itemIds],
  );

  return rows.map((row) => ({
    menuItemId: row.menu_item_id,
    groupId: row.group_id,
    groupName: row.group_name,
    minSelect: row.min_select,
    maxSelect: row.max_select,
    modifierId: row.modifier_id,
    modifierName: row.modifier_name,
    priceDeltaPaise: row.price_delta_paise,
  }));
}
