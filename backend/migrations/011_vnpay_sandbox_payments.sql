ALTER TABLE orders
  ADD COLUMN payment_status VARCHAR(24) NOT NULL DEFAULT 'not_required' AFTER payment_method;

ALTER TABLE payment_transactions
  ADD COLUMN merchant_reference VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER provider,
  ADD COLUMN vnpay_create_date CHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER merchant_reference,
  ADD COLUMN vnpay_expire_date CHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER vnpay_create_date,
  ADD COLUMN expires_at DATETIME NULL AFTER initiated_at,
  ADD COLUMN next_reconcile_at DATETIME NULL AFTER expires_at,
  ADD COLUMN reconcile_attempts INT UNSIGNED NOT NULL DEFAULT 0 AFTER next_reconcile_at,
  ADD COLUMN reconcile_lease_expires_at DATETIME NULL AFTER reconcile_attempts,
  ADD COLUMN reconcile_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER reconcile_lease_expires_at,
  ADD COLUMN review_required BOOLEAN NOT NULL DEFAULT FALSE AFTER reconcile_token,
  ADD UNIQUE KEY uq_payment_transactions_order (order_id),
  ADD UNIQUE KEY uq_payment_transactions_merchant_reference (merchant_reference),
  ADD KEY ix_payment_transactions_reconcile (status, next_reconcile_at, reconcile_lease_expires_at);
