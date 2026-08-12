CREATE TABLE allergens (
  id TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(40) NOT NULL,
  slug VARCHAR(40) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_allergens_slug (slug)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  restaurant_id INT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_restaurant_name (restaurant_id, name),
  KEY idx_categories_restaurant_order (restaurant_id, sort_order),
  CONSTRAINT fk_categories_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE menu_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(300) NOT NULL,
  price_paise INT UNSIGNED NOT NULL,
  image_key VARCHAR(255) NULL,
  is_veg TINYINT(1) NOT NULL,
  spice_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
  prep_minutes TINYINT UNSIGNED NOT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_menu_items_category (category_id, is_available, sort_order),
  CONSTRAINT chk_menu_items_spice CHECK (spice_level BETWEEN 0 AND 3),
  CONSTRAINT chk_menu_items_prep CHECK (prep_minutes BETWEEN 1 AND 120),
  CONSTRAINT fk_menu_items_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE menu_item_allergens (
  menu_item_id INT UNSIGNED NOT NULL,
  allergen_id TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (menu_item_id, allergen_id),
  KEY idx_menu_item_allergens_allergen (allergen_id),
  CONSTRAINT fk_menu_item_allergens_item FOREIGN KEY (menu_item_id) REFERENCES menu_items (id) ON DELETE CASCADE,
  CONSTRAINT fk_menu_item_allergens_allergen FOREIGN KEY (allergen_id) REFERENCES allergens (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE modifier_groups (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  restaurant_id INT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  min_select TINYINT UNSIGNED NOT NULL DEFAULT 0,
  max_select TINYINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_modifier_groups_restaurant_name (restaurant_id, name),
  CONSTRAINT chk_modifier_groups_select CHECK (max_select >= min_select AND max_select >= 1),
  CONSTRAINT fk_modifier_groups_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE menu_item_modifier_groups (
  menu_item_id INT UNSIGNED NOT NULL,
  group_id INT UNSIGNED NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (menu_item_id, group_id),
  KEY idx_menu_item_modifier_groups_group (group_id),
  CONSTRAINT fk_menu_item_modifier_groups_item FOREIGN KEY (menu_item_id) REFERENCES menu_items (id) ON DELETE CASCADE,
  CONSTRAINT fk_menu_item_modifier_groups_group FOREIGN KEY (group_id) REFERENCES modifier_groups (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE modifiers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  group_id INT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  price_delta_paise INT NOT NULL DEFAULT 0,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_modifiers_group (group_id, sort_order),
  CONSTRAINT fk_modifiers_group FOREIGN KEY (group_id) REFERENCES modifier_groups (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

ALTER TABLE restaurants
  ADD COLUMN is_pure_veg TINYINT(1) NOT NULL DEFAULT 0 AFTER price_band,
  ADD KEY idx_restaurants_pure_veg (is_active, is_pure_veg, rating_avg DESC, id);
