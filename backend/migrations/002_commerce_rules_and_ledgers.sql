ALTER TABLE orders
  ADD COLUMN points_redeemed BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER points_discount_amount,
  ADD COLUMN order_earn_rate_snapshot BIGINT UNSIGNED NOT NULL DEFAULT 10000,
  ADD COLUMN point_discount_value_snapshot BIGINT UNSIGNED NOT NULL DEFAULT 100,
  ADD COLUMN redemption_cap_percent_snapshot TINYINT UNSIGNED NOT NULL DEFAULT 10;

ALTER TABLE voucher_usages
  ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'used' AFTER discount_amount,
  DROP INDEX uq_voucher_usages_user_voucher,
  ADD KEY ix_voucher_usages_user_voucher_status (user_voucher_id, status);

ALTER TABLE reward_redemptions
  ADD UNIQUE KEY uq_reward_redemptions_user_reward (user_id, reward_id),
  ADD UNIQUE KEY uq_reward_redemptions_user_voucher (user_id, voucher_id);

ALTER TABLE point_transactions
  ADD UNIQUE KEY uq_point_transactions_order_type (order_id, transaction_type);

INSERT IGNORE INTO loyalty_rules (code, name, rule_type, parameters, is_active)
VALUES
  ('order_earn_rate', 'Tỷ lệ tích điểm', 'earn_rate', JSON_OBJECT('spendPerPoint', 10000), TRUE),
  ('point_discount_value', 'Giá trị quy đổi điểm', 'point_value', JSON_OBJECT('discountPerPoint', 100), TRUE),
  ('redemption_cap', 'Giới hạn dùng điểm mỗi đơn', 'redemption_cap', JSON_OBJECT('percent', 10), TRUE);
