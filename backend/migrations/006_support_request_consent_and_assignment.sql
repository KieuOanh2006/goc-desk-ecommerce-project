ALTER TABLE support_requests
  ADD COLUMN product_reference VARCHAR(64) NULL AFTER reference_code,
  ADD COLUMN privacy_consent_at DATETIME NULL AFTER product_reference,
  ADD COLUMN request_idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER privacy_consent_at,
  ADD COLUMN request_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER request_idempotency_key,
  ADD COLUMN assigned_to_user_id BIGINT UNSIGNED NULL AFTER responded_by_user_id,
  ADD UNIQUE KEY uq_support_requests_reference_code (reference_code),
  ADD UNIQUE KEY uq_support_requests_idempotency (request_idempotency_key),
  ADD KEY ix_support_requests_assignee_status_date (assigned_to_user_id, status, created_at),
  ADD CONSTRAINT fk_support_requests_assignee FOREIGN KEY (assigned_to_user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE;
