CREATE TABLE customer_favorites (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customer_favorites_user_product (user_id, product_id),
  KEY ix_customer_favorites_product (product_id),
  CONSTRAINT fk_customer_favorites_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_customer_favorites_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE support_requests
  ADD COLUMN reference_code VARCHAR(64) NULL AFTER subject;

ALTER TABLE support_conversations
  ADD COLUMN create_idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER assigned_to_user_id,
  ADD COLUMN last_read_member_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER last_message_at,
  ADD COLUMN last_read_staff_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER last_read_member_message_id,
  ADD UNIQUE KEY uq_support_conversation_create_key (user_id, create_idempotency_key);

ALTER TABLE support_messages
  ADD COLUMN idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER body,
  ADD UNIQUE KEY uq_support_message_idempotency (conversation_id, sender_user_id, idempotency_key);
