export async function findMenuItems(connection, restaurantId, itemIds) {
  const [rows] = await connection.query(
    `SELECT mi.id, mi.name, mi.price_paise, mi.is_available
       FROM menu_items mi
       JOIN categories c ON c.id = mi.category_id
      WHERE c.restaurant_id = ? AND mi.id IN (?) AND mi.deleted_at IS NULL`,
    [restaurantId, itemIds],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    pricePaise: row.price_paise,
    isAvailable: Boolean(row.is_available),
  }));
}

export async function findModifiers(connection, restaurantId, modifierIds) {
  const [rows] = await connection.query(
    `SELECT m.id, m.name, m.price_delta_paise, m.group_id
       FROM modifiers m
       JOIN modifier_groups g ON g.id = m.group_id
      WHERE g.restaurant_id = ? AND m.id IN (?)`,
    [restaurantId, modifierIds],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    priceDeltaPaise: row.price_delta_paise,
    groupId: row.group_id,
  }));
}

export async function findItemModifierGroups(connection, itemIds) {
  const [rows] = await connection.query(
    `SELECT link.menu_item_id, g.id AS group_id, g.name, g.min_select, g.max_select
       FROM menu_item_modifier_groups link
       JOIN modifier_groups g ON g.id = link.group_id
      WHERE link.menu_item_id IN (?)`,
    [itemIds],
  );

  return rows.map((row) => ({
    menuItemId: row.menu_item_id,
    groupId: row.group_id,
    name: row.name,
    minSelect: row.min_select,
    maxSelect: row.max_select,
  }));
}
