ALTER TABLE products
  ADD COLUMN warranty_months SMALLINT UNSIGNED NOT NULL DEFAULT 12
    COMMENT 'Default warranty duration for new order items';

ALTER TABLE order_items
  ADD COLUMN warranty_months_snapshot SMALLINT UNSIGNED NOT NULL DEFAULT 12
    COMMENT 'Warranty duration captured when the order was placed';

CREATE TABLE order_item_serials (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  unit_number SMALLINT UNSIGNED NOT NULL,
  serial_number VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  warranty_months_snapshot SMALLINT UNSIGNED NOT NULL,
  delivered_at DATETIME NULL,
  warranty_expires_at DATETIME NULL,
  assigned_by_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_order_item_serials_serial (serial_number),
  UNIQUE KEY uq_order_item_serials_unit (order_item_id, unit_number),
  KEY ix_order_item_serials_order (order_id, order_item_id),
  KEY ix_order_item_serials_lookup (serial_number, warranty_expires_at),
  CONSTRAINT ck_order_item_serials_warranty_months CHECK (warranty_months_snapshot > 0),
  CONSTRAINT fk_order_item_serials_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_order_item_serials_item FOREIGN KEY (order_item_id)
    REFERENCES order_items (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_order_item_serials_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_order_item_serials_assignee FOREIGN KEY (assigned_by_user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
