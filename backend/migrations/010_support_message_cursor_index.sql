ALTER TABLE support_messages
  ADD KEY ix_support_messages_conversation_id (conversation_id, id);
