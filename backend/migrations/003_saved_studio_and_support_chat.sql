ALTER TABLE saved_setups
  ADD COLUMN workspace_state JSON NULL AFTER notes;

INSERT IGNORE INTO room_templates (name, slug, description, room_config, is_active)
VALUES
  ('Phòng ngủ khép kín', 'bedroom', 'Phòng khép kín, phân vùng nghỉ ngơi và làm việc.', JSON_OBJECT('source', 'studio-presets'), TRUE),
  ('Phòng có cửa sổ', 'window', 'Bàn đặt cạnh cửa sổ, đón ánh sáng tự nhiên.', JSON_OBJECT('source', 'studio-presets'), TRUE),
  ('Cửa sổ và ban công', 'balcony', 'Có cửa sổ riêng và cửa kính ra ban công.', JSON_OBJECT('source', 'studio-presets'), TRUE);

CREATE TABLE support_conversations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  assigned_to_user_id BIGINT UNSIGNED NULL,
  subject VARCHAR(160) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_message_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_support_conversations_user_date (user_id, last_message_at),
  KEY ix_support_conversations_status_date (status, last_message_at),
  CONSTRAINT fk_support_conversations_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_support_conversations_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_support_conversations_assignee FOREIGN KEY (assigned_to_user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE support_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_user_id BIGINT UNSIGNED NOT NULL,
  body VARCHAR(3000) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_support_messages_conversation_date (conversation_id, created_at, id),
  CONSTRAINT fk_support_messages_conversation FOREIGN KEY (conversation_id)
    REFERENCES support_conversations (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_support_messages_sender FOREIGN KEY (sender_user_id)
    REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
