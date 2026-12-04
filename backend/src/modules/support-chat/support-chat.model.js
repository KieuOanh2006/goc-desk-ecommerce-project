const pool = require('../../config/database');

function createSupportChatModel(database = pool) {
  async function withTransaction(callback) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const result = await callback(connection);
      if (result?.error) { await connection.rollback(); return result; }
      await connection.commit(); return result;
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }

  async function listMine(userId, { limit = 50, beforeId = null } = {}) {
    const [rows] = await database.execute(
      `SELECT c.id, c.order_id, c.subject, c.status, c.created_at, c.updated_at, c.last_message_at,
        CAST(c.assigned_to_user_id AS CHAR) AS assigned_to_user_id,
        (SELECT m.body FROM support_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
        (SELECT u.role FROM support_messages m JOIN users u ON u.id = m.sender_user_id WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_sender_role,
        (SELECT COUNT(*) FROM support_messages m JOIN users u ON u.id = m.sender_user_id
          WHERE m.conversation_id = c.id AND m.id > c.last_read_member_message_id AND u.role <> 'member') AS unread_count
       FROM support_conversations c WHERE c.user_id = ? AND (? IS NULL OR c.id < ?)
       ORDER BY c.id DESC LIMIT ?`,
      [userId, beforeId, beforeId, limit],
    );
    return rows.map((row) => ({
      id: String(row.id), orderId: row.order_id == null ? null : String(row.order_id), subject: row.subject,
      status: row.status, lastMessage: row.last_message, lastSenderRole: row.last_sender_role,
      unreadCount: Number(row.unread_count), assignedToUserId: row.assigned_to_user_id,
      createdAt: row.created_at, updatedAt: row.updated_at, lastMessageAt: row.last_message_at,
    }));
  }

  async function createConversation(userId, input) {
    return withTransaction(async (connection) => {
      const [users] = await connection.execute(
        `SELECT id FROM users WHERE id = ? AND role = 'member' AND account_status = 'active' LIMIT 1 FOR UPDATE`, [userId],
      );
      if (!users[0]) return { error: 'MEMBER_NOT_FOUND' };
      const [existing] = await connection.execute(
        'SELECT id, subject, order_id, status FROM support_conversations WHERE user_id = ? AND create_idempotency_key = ? LIMIT 1 FOR UPDATE',
        [userId, input.idempotencyKey],
      );
      if (existing[0]) return {
        id: String(existing[0].id), subject: existing[0].subject,
        status: existing[0].status, orderId: existing[0].order_id == null ? null : String(existing[0].order_id), replayed: true,
      };
      if (input.orderId) {
        const [orders] = await connection.execute(
          'SELECT id FROM orders WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE', [input.orderId, userId],
        );
        if (!orders[0]) return { error: 'SUPPORT_ORDER_NOT_FOUND' };
      }
      const [inserted] = await connection.execute(
        'INSERT INTO support_conversations (user_id, order_id, subject, create_idempotency_key) VALUES (?, ?, ?, ?)',
        [userId, input.orderId || null, input.subject, input.idempotencyKey],
      );
      const id = String(inserted.insertId);
      const [message] = await connection.execute(
        'INSERT INTO support_messages (conversation_id, sender_user_id, body, idempotency_key) VALUES (?, ?, ?, ?)',
        [id, userId, input.body, input.idempotencyKey],
      );
      await connection.execute(
        'UPDATE support_conversations SET last_read_member_message_id = ?, last_message_at = CURRENT_TIMESTAMP WHERE id = ?',
        [message.insertId, id],
      );
      return { id, subject: input.subject, status: 'open', orderId: input.orderId || null };
    });
  }

  async function listMessages(conversationId, ownerUserId = null, {
    beforeId = null, limit = 50, staff = false,
  } = {}) {
    const params = ownerUserId == null ? [conversationId] : [conversationId, ownerUserId];
    const ownerClause = ownerUserId == null ? '' : ' AND c.user_id = ?';
    const [conversations] = await database.execute(
      `SELECT c.id, c.subject, c.status, c.user_id, CAST(c.assigned_to_user_id AS CHAR) AS assigned_to_user_id,
              u.full_name AS member_name, u.email AS member_email, CAST(c.order_id AS CHAR) AS order_id
       FROM support_conversations c JOIN users u ON u.id = c.user_id
       WHERE c.id = ?${ownerClause} LIMIT 1`, params,
    );
    const conversation = conversations[0];
    if (!conversation) return null;
    const [messages] = await database.execute(
      `SELECT m.id, m.sender_user_id, u.full_name AS sender_name, u.role AS sender_role, m.body, m.created_at
       FROM support_messages m JOIN users u ON u.id = m.sender_user_id
       WHERE m.conversation_id = ? AND (? IS NULL OR m.id < ?)
       ORDER BY m.id DESC LIMIT ?`,
      [conversationId, beforeId, beforeId, limit],
    );
    const ordered = messages.reverse();
    const readThrough = ordered.at(-1)?.id || 0;
    if (readThrough) {
      const column = staff ? 'last_read_staff_message_id' : 'last_read_member_message_id';
      await database.execute(
        `UPDATE support_conversations SET ${column} = GREATEST(${column}, ?) WHERE id = ?`, [readThrough, conversationId],
      );
    }
    return {
      conversation: {
        id: String(conversation.id), subject: conversation.subject, status: conversation.status,
        assignedToUserId: conversation.assigned_to_user_id,
        memberName: conversation.member_name, memberEmail: conversation.member_email, orderId: conversation.order_id,
      },
      messages: ordered.map((row) => ({
        id: String(row.id), senderId: String(row.sender_user_id), senderName: row.sender_name,
        senderRole: row.sender_role, body: row.body, createdAt: row.created_at,
      })),
      hasOlder: messages.length === limit,
      beforeId: ordered[0] ? String(ordered[0].id) : null,
    };
  }

  async function addMessage(conversationId, senderUserId, body, {
    ownerUserId = null, staff = false, idempotencyKey,
  } = {}) {
    return withTransaction(async (connection) => {
      const params = ownerUserId == null ? [conversationId] : [conversationId, ownerUserId];
      const ownerClause = ownerUserId == null ? '' : ' AND user_id = ?';
      const [rows] = await connection.execute(
        'SELECT id, user_id, status FROM support_conversations WHERE id = ?' + ownerClause + ' LIMIT 1 FOR UPDATE', params,
      );
      const conversation = rows[0];
      if (!conversation) return { error: 'SUPPORT_CONVERSATION_NOT_FOUND' };
      const [existing] = await connection.execute(
        'SELECT id FROM support_messages WHERE conversation_id = ? AND sender_user_id = ? AND idempotency_key = ? LIMIT 1',
        [conversationId, senderUserId, idempotencyKey],
      );
      if (existing[0]) return { conversationId: String(conversationId), messageId: String(existing[0].id), replayed: true };
      if (conversation.status !== 'open') return { error: 'SUPPORT_CONVERSATION_CLOSED' };
      const [inserted] = await connection.execute(
        'INSERT INTO support_messages (conversation_id, sender_user_id, body, idempotency_key) VALUES (?, ?, ?, ?)',
        [conversationId, senderUserId, body, idempotencyKey],
      );
      const readColumn = staff ? 'last_read_staff_message_id' : 'last_read_member_message_id';
      await connection.execute(
        `UPDATE support_conversations SET last_message_at = CURRENT_TIMESTAMP, ${readColumn} = GREATEST(${readColumn}, ?),
          assigned_to_user_id = COALESCE(?, assigned_to_user_id) WHERE id = ?`,
        [inserted.insertId, staff ? senderUserId : null, conversationId],
      );
      return { conversationId: String(conversationId), messageId: String(inserted.insertId) };
    });
  }

  async function listAdmin({ status, limit = 50, beforeId = null } = {}) {
    const conditions = [];
    const params = [];
    if (status) { conditions.push('c.status = ?'); params.push(status); }
    if (beforeId) { conditions.push('c.id < ?'); params.push(beforeId); }
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const [rows] = await database.execute(
      `SELECT c.id, c.user_id, u.full_name, u.email, CAST(c.assigned_to_user_id AS CHAR) AS assigned_to_user_id,
        c.order_id, c.subject, c.status, c.created_at, c.updated_at, c.last_message_at,
        (SELECT m.body FROM support_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
        (SELECT COUNT(*) FROM support_messages m JOIN users sender ON sender.id = m.sender_user_id
          WHERE m.conversation_id = c.id AND m.id > c.last_read_staff_message_id AND sender.role = 'member') AS unread_count
       FROM support_conversations c JOIN users u ON u.id = c.user_id ${where}
       ORDER BY c.id DESC LIMIT ?`,
      [...params, limit],
    );
    return rows.map((row) => ({
      id: String(row.id), userId: String(row.user_id), memberName: row.full_name, memberEmail: row.email,
      orderId: row.order_id == null ? null : String(row.order_id), subject: row.subject, status: row.status,
      assignedToUserId: row.assigned_to_user_id, unreadCount: Number(row.unread_count),
      lastMessage: row.last_message, createdAt: row.created_at, lastMessageAt: row.last_message_at,
    }));
  }

  async function updateConversation(conversationId, changes, actorUserId) {
    return withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT id, status FROM support_conversations WHERE id = ? LIMIT 1 FOR UPDATE', [conversationId],
      );
      if (!rows[0]) return { error: 'SUPPORT_CONVERSATION_NOT_FOUND' };
      if (changes.assignedToUserId !== undefined && changes.assignedToUserId !== null) {
        const [assignees] = await connection.execute(
          `SELECT id FROM users WHERE id = ? AND role IN ('admin', 'order_support_staff')
           AND account_status = 'active' LIMIT 1`, [changes.assignedToUserId],
        );
        if (!assignees[0]) return { error: 'SUPPORT_ASSIGNEE_INVALID' };
      }
      const status = changes.status ?? rows[0].status;
      const assignee = changes.assignedToUserId === undefined ? actorUserId : changes.assignedToUserId;
      await connection.execute(
        'UPDATE support_conversations SET status = ?, assigned_to_user_id = ? WHERE id = ?', [status, assignee, conversationId],
      );
      return { id: String(conversationId), status, assignedToUserId: assignee == null ? null : String(assignee) };
    });
  }

  return {
    addMessage,
    createConversation,
    findMessages: listMessages,
    listAdmin,
    listMine,
    updateConversation,
    updateStatus: (conversationId, status, actorUserId) => updateConversation(conversationId, { status }, actorUserId),
  };
}

module.exports = { createSupportChatModel };
