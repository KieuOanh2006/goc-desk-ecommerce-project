ALTER TABLE newsletter_subscriptions
  MODIFY COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending',
  MODIFY COLUMN subscribed_at DATETIME NULL,
  ADD COLUMN consent_at DATETIME NULL,
  ADD COLUMN confirmed_at DATETIME NULL,
  ADD COLUMN confirmation_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN confirmation_expires_at DATETIME NULL,
  ADD COLUMN last_confirmation_sent_at DATETIME NULL,
  ADD UNIQUE KEY uq_newsletter_confirmation_token (confirmation_token_hash),
  ADD KEY ix_newsletter_subscriptions_status (status, confirmed_at);

UPDATE newsletter_subscriptions SET status = 'unverified', subscribed_at = NULL WHERE status = 'subscribed';

CREATE TABLE newsletter_unsubscribe_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subscription_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_newsletter_unsubscribe_token_hash (token_hash),
  KEY ix_newsletter_unsubscribe_subscription (subscription_id, created_at),
  CONSTRAINT fk_newsletter_unsubscribe_subscription FOREIGN KEY (subscription_id)
    REFERENCES newsletter_subscriptions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE newsletter_campaigns (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subject VARCHAR(180) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  created_by_user_id BIGINT UNSIGNED NULL,
  recipient_count INT UNSIGNED NOT NULL DEFAULT 0,
  sent_count INT UNSIGNED NOT NULL DEFAULT 0,
  uncertain_count INT UNSIGNED NOT NULL DEFAULT 0,
  failed_count INT UNSIGNED NOT NULL DEFAULT 0,
  skipped_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_newsletter_campaign_status_date (status, created_at),
  CONSTRAINT fk_newsletter_campaign_author FOREIGN KEY (created_by_user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE newsletter_campaign_recipients (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaign_id BIGINT UNSIGNED NOT NULL,
  subscription_id BIGINT UNSIGNED NULL,
  recipient_email VARCHAR(254) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued',
  last_error_code VARCHAR(60) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_newsletter_campaign_recipient (campaign_id, recipient_email),
  KEY ix_newsletter_campaign_recipient_status (campaign_id, status),
  CONSTRAINT fk_newsletter_campaign_recipient_campaign FOREIGN KEY (campaign_id)
    REFERENCES newsletter_campaigns (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_newsletter_campaign_recipient_subscription FOREIGN KEY (subscription_id)
    REFERENCES newsletter_subscriptions (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
