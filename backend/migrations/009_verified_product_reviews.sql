ALTER TABLE product_reviews
  ADD COLUMN order_item_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD COLUMN purchase_verified BOOLEAN NOT NULL DEFAULT FALSE AFTER order_item_id,
  ADD COLUMN review_bonus_points BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER purchase_verified,
  ADD COLUMN rejection_reason VARCHAR(1000) NULL AFTER admin_response,
  ADD KEY ix_product_reviews_purchase (product_id, user_id, purchase_verified),
  ADD CONSTRAINT fk_product_reviews_order_item FOREIGN KEY (order_item_id)
    REFERENCES order_items (id) ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE product_reviews pr
JOIN (
  SELECT oi.product_id, o.user_id, MAX(oi.id) AS order_item_id
  FROM order_items oi
  JOIN orders o ON o.id = oi.order_id
  WHERE o.order_status = 'delivered' AND oi.product_id IS NOT NULL
  GROUP BY oi.product_id, o.user_id
) delivered ON delivered.product_id = pr.product_id AND delivered.user_id = pr.user_id
SET pr.order_item_id = delivered.order_item_id, pr.purchase_verified = TRUE;

ALTER TABLE point_transactions
  ADD COLUMN review_id BIGINT UNSIGNED NULL AFTER reward_redemption_id,
  ADD UNIQUE KEY uq_point_transactions_review_type (review_id, transaction_type),
  ADD CONSTRAINT fk_point_transactions_review FOREIGN KEY (review_id)
    REFERENCES product_reviews (id) ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT IGNORE INTO loyalty_rules (code, name, rule_type, parameters, is_active)
VALUES ('review_bonus', 'Điểm thưởng đánh giá', 'review_bonus', JSON_OBJECT('points', 5), TRUE);
