ALTER TABLE orders
  ADD COLUMN checkout_quote_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER user_id,
  ADD COLUMN idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER checkout_quote_id,
  ADD COLUMN idempotency_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER idempotency_key,
  ADD UNIQUE KEY uq_orders_user_idempotency (user_id, idempotency_key),
  ADD UNIQUE KEY uq_orders_checkout_quote (checkout_quote_id);

CREATE TABLE checkout_quotes (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  calculation_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  quote_json JSON NOT NULL,
  expires_at DATETIME NOT NULL,
  consumed_order_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_checkout_quotes_user_expiry (user_id, expires_at),
  UNIQUE KEY uq_checkout_quotes_consumed_order (consumed_order_id),
  CONSTRAINT fk_checkout_quotes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_checkout_quotes_order FOREIGN KEY (consumed_order_id) REFERENCES orders(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
