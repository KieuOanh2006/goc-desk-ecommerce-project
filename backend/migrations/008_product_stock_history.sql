CREATE TABLE product_stock_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NOT NULL,
  changed_by_user_id BIGINT UNSIGNED NULL,
  previous_quantity INT UNSIGNED NOT NULL,
  new_quantity INT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_product_stock_movements_changed_at (changed_at, id),
  KEY ix_product_stock_movements_variant_changed_at (variant_id, changed_at),
  CONSTRAINT fk_product_stock_movements_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_product_stock_movements_variant FOREIGN KEY (variant_id)
    REFERENCES product_variants (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_product_stock_movements_user FOREIGN KEY (changed_by_user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT ck_product_stock_movements_changed CHECK (previous_quantity <> new_quantity)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
