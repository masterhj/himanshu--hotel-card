import { pool } from '../../db/pool.js';

export async function refreshSearchText(connection, restaurantId) {
  const [[restaurant]] = await connection.query(
    'SELECT name, description FROM restaurants WHERE id = ?',
    [restaurantId],
  );

  const [cuisineRows] = await connection.query(
    `SELECT c.name
       FROM restaurant_cuisines rc
       JOIN cuisines c ON c.id = rc.cuisine_id
      WHERE rc.restaurant_id = ?`,
    [restaurantId],
  );

  const [itemRows] = await connection.query(
    `SELECT mi.name, mi.is_veg, mi.is_available
       FROM categories cat
       JOIN menu_items mi ON mi.category_id = cat.id
      WHERE cat.restaurant_id = ? AND mi.deleted_at IS NULL`,
    [restaurantId],
  );

  const searchText = [
    restaurant.name,
    restaurant.description,
    ...cuisineRows.map((row) => row.name),
    ...itemRows.filter((row) => row.is_available).map((row) => row.name),
  ].join(' ');

  const isPureVeg = itemRows.length > 0 && itemRows.every((row) => row.is_veg === 1);

  await connection.query(
    'UPDATE restaurants SET search_text = ?, is_pure_veg = ? WHERE id = ?',
    [searchText, isPureVeg ? 1 : 0, restaurantId],
  );
}

export async function findRestaurantSlug(restaurantId) {
  const [rows] = await pool.query('SELECT slug FROM restaurants WHERE id = ?', [restaurantId]);
  return rows.length ? rows[0].slug : null;
}

export async function findCategory(restaurantId, categoryId) {
  const [rows] = await pool.query(
    'SELECT id, name, sort_order FROM categories WHERE restaurant_id = ? AND id = ?',
    [restaurantId, categoryId],
  );

  return rows.length
    ? { id: rows[0].id, name: rows[0].name, sortOrder: rows[0].sort_order }
    : null;
}

export async function insertCategory(connection, restaurantId, { name, sortOrder }) {
  const [result] = await connection.query(
    'INSERT INTO categories (restaurant_id, name, sort_order) VALUES (?, ?, ?)',
    [restaurantId, name, sortOrder],
  );

  return result.insertId;
}

export async function updateCategory(connection, restaurantId, categoryId, { name, sortOrder }) {
  const [result] = await connection.query(
    'UPDATE categories SET name = ?, sort_order = ? WHERE restaurant_id = ? AND id = ?',
    [name, sortOrder, restaurantId, categoryId],
  );

  return result.affectedRows;
}

export async function deleteCategory(connection, restaurantId, categoryId) {
  const [result] = await connection.query(
    'DELETE FROM categories WHERE restaurant_id = ? AND id = ?',
    [restaurantId, categoryId],
  );

  return result.affectedRows;
}

export async function findItem(restaurantId, itemId) {
  const [rows] = await pool.query(
    `SELECT mi.id, mi.category_id, mi.name, mi.description, mi.price_paise, mi.image_key,
            mi.is_veg, mi.spice_level, mi.prep_minutes, mi.is_available, mi.sort_order
       FROM menu_items mi
       JOIN categories cat ON cat.id = mi.category_id
      WHERE cat.restaurant_id = ? AND mi.id = ? AND mi.deleted_at IS NULL`,
    [restaurantId, itemId],
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  return {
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
    sortOrder: row.sort_order,
  };
}

export async function insertItem(connection, categoryId, item) {
  const [result] = await connection.query(
    `INSERT INTO menu_items
       (category_id, name, description, price_paise, image_key, is_veg, spice_level,
        prep_minutes, is_available, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      categoryId,
      item.name,
      item.description,
      item.pricePaise,
      item.imageKey ?? null,
      item.isVeg ? 1 : 0,
      item.spiceLevel,
      item.prepMinutes,
      item.isAvailable ? 1 : 0,
      item.sortOrder,
    ],
  );

  return result.insertId;
}

export async function updateItem(connection, restaurantId, itemId, item) {
  const [result] = await connection.query(
    `UPDATE menu_items mi
       JOIN categories cat ON cat.id = mi.category_id
        SET mi.category_id = ?, mi.name = ?, mi.description = ?, mi.price_paise = ?,
            mi.image_key = ?, mi.is_veg = ?, mi.spice_level = ?, mi.prep_minutes = ?,
            mi.is_available = ?, mi.sort_order = ?
      WHERE cat.restaurant_id = ? AND mi.id = ? AND mi.deleted_at IS NULL`,
    [
      item.categoryId,
      item.name,
      item.description,
      item.pricePaise,
      item.imageKey ?? null,
      item.isVeg ? 1 : 0,
      item.spiceLevel,
      item.prepMinutes,
      item.isAvailable ? 1 : 0,
      item.sortOrder,
      restaurantId,
      itemId,
    ],
  );

  return result.affectedRows;
}

export async function setItemAvailability(connection, restaurantId, itemId, isAvailable) {
  const [result] = await connection.query(
    `UPDATE menu_items mi
       JOIN categories cat ON cat.id = mi.category_id
        SET mi.is_available = ?
      WHERE cat.restaurant_id = ? AND mi.id = ? AND mi.deleted_at IS NULL`,
    [isAvailable ? 1 : 0, restaurantId, itemId],
  );

  return result.affectedRows;
}

export async function softDeleteItem(connection, restaurantId, itemId) {
  const [result] = await connection.query(
    `UPDATE menu_items mi
       JOIN categories cat ON cat.id = mi.category_id
        SET mi.deleted_at = CURRENT_TIMESTAMP
      WHERE cat.restaurant_id = ? AND mi.id = ? AND mi.deleted_at IS NULL`,
    [restaurantId, itemId],
  );

  return result.affectedRows;
}

export async function replaceItemAllergens(connection, itemId, allergenSlugs) {
  await connection.query('DELETE FROM menu_item_allergens WHERE menu_item_id = ?', [itemId]);

  if (allergenSlugs.length === 0) return;

  await connection.query(
    `INSERT INTO menu_item_allergens (menu_item_id, allergen_id)
     SELECT ?, id FROM allergens WHERE slug IN (?)`,
    [itemId, allergenSlugs],
  );
}

export async function countAllergens(slugs) {
  if (slugs.length === 0) return 0;

  const [rows] = await pool.query('SELECT COUNT(*) AS total FROM allergens WHERE slug IN (?)', [
    slugs,
  ]);

  return Number(rows[0].total);
}

export async function listModifierGroups(restaurantId) {
  const [rows] = await pool.query(
    `SELECT g.id, g.name, g.min_select, g.max_select,
            m.id AS modifier_id, m.name AS modifier_name, m.price_delta_paise, m.sort_order
       FROM modifier_groups g
       LEFT JOIN modifiers m ON m.group_id = g.id
      WHERE g.restaurant_id = ?
      ORDER BY g.name, m.sort_order`,
    [restaurantId],
  );

  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.id)) {
      groups.set(row.id, {
        id: row.id,
        name: row.name,
        minSelect: row.min_select,
        maxSelect: row.max_select,
        modifiers: [],
      });
    }

    if (row.modifier_id !== null) {
      groups.get(row.id).modifiers.push({
        id: row.modifier_id,
        name: row.modifier_name,
        priceDeltaPaise: row.price_delta_paise,
      });
    }
  }

  return [...groups.values()];
}

export async function insertModifierGroup(connection, restaurantId, { name, minSelect, maxSelect }) {
  const [result] = await connection.query(
    'INSERT INTO modifier_groups (restaurant_id, name, min_select, max_select) VALUES (?, ?, ?, ?)',
    [restaurantId, name, minSelect, maxSelect],
  );

  return result.insertId;
}

export async function updateModifierGroup(connection, restaurantId, groupId, group) {
  const [result] = await connection.query(
    'UPDATE modifier_groups SET name = ?, min_select = ?, max_select = ? WHERE restaurant_id = ? AND id = ?',
    [group.name, group.minSelect, group.maxSelect, restaurantId, groupId],
  );

  return result.affectedRows;
}

export async function deleteModifierGroup(connection, restaurantId, groupId) {
  const [result] = await connection.query(
    'DELETE FROM modifier_groups WHERE restaurant_id = ? AND id = ?',
    [restaurantId, groupId],
  );

  return result.affectedRows;
}

export async function replaceModifiers(connection, groupId, modifiers) {
  await connection.query('DELETE FROM modifiers WHERE group_id = ?', [groupId]);

  if (modifiers.length === 0) return;

  await connection.query(
    'INSERT INTO modifiers (group_id, name, price_delta_paise, sort_order) VALUES ?',
    [modifiers.map((modifier, index) => [groupId, modifier.name, modifier.priceDeltaPaise, index])],
  );
}
