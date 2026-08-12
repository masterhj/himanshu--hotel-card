CREATE TABLE dining_sessions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  table_id INT UNSIGNED NOT NULL,
  opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at TIMESTAMP NULL DEFAULT NULL,
  open_table_id INT UNSIGNED AS (IF(closed_at IS NULL, table_id, NULL)) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_dining_sessions_open_table (open_table_id),
  KEY idx_dining_sessions_table (table_id, opened_at),
  CONSTRAINT fk_dining_sessions_table FOREIGN KEY (table_id) REFERENCES dining_tables (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE orders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  restaurant_id INT UNSIGNED NOT NULL,
  session_id INT UNSIGNED NOT NULL,
  status ENUM('placed', 'accepted', 'preparing', 'ready', 'served', 'rejected', 'cancelled') NOT NULL DEFAULT 'placed',
  subtotal_paise INT UNSIGNED NOT NULL,
  tax_paise INT UNSIGNED NOT NULL,
  tax_rate_bps SMALLINT UNSIGNED NOT NULL,
  total_paise INT UNSIGNED NOT NULL,
  idempotency_key VARCHAR(80) NOT NULL,
  placed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at TIMESTAMP NULL DEFAULT NULL,
  preparing_at TIMESTAMP NULL DEFAULT NULL,
  ready_at TIMESTAMP NULL DEFAULT NULL,
  served_at TIMESTAMP NULL DEFAULT NULL,
  cancelled_at TIMESTAMP NULL DEFAULT NULL,
  cancellation_reason VARCHAR(200) NULL DEFAULT NULL,
  is_open TINYINT(1) AS (status IN ('placed', 'accepted', 'preparing', 'ready')) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orders_idempotency (restaurant_id, idempotency_key),
  KEY idx_orders_board (restaurant_id, is_open, placed_at),
  KEY idx_orders_session (session_id, placed_at),
  KEY idx_orders_revenue (restaurant_id, status, placed_at),
  CONSTRAINT fk_orders_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (id) ON DELETE CASCADE,
  CONSTRAINT fk_orders_session FOREIGN KEY (session_id) REFERENCES dining_sessions (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE order_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id INT UNSIGNED NOT NULL,
  menu_item_id INT UNSIGNED NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  unit_price_paise INT UNSIGNED NOT NULL,
  note VARCHAR(200) NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_order_items_order (order_id),
  KEY idx_order_items_menu_item (menu_item_id),
  CONSTRAINT chk_order_items_quantity CHECK (quantity BETWEEN 1 AND 99),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_menu_item FOREIGN KEY (menu_item_id) REFERENCES menu_items (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE order_item_modifiers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_item_id INT UNSIGNED NOT NULL,
  modifier_id INT UNSIGNED NOT NULL,
  modifier_name VARCHAR(80) NOT NULL,
  price_delta_paise INT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_order_item_modifiers_item (order_item_id),
  KEY idx_order_item_modifiers_modifier (modifier_id),
  CONSTRAINT fk_order_item_modifiers_item FOREIGN KEY (order_item_id) REFERENCES order_items (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_item_modifiers_modifier FOREIGN KEY (modifier_id) REFERENCES modifiers (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE reviews (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  restaurant_id INT UNSIGNED NOT NULL,
  session_id INT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  body VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviews_session (session_id),
  KEY idx_reviews_restaurant (restaurant_id, created_at DESC),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_reviews_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_session FOREIGN KEY (session_id) REFERENCES dining_sessions (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
