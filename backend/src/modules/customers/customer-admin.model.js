const pool = require('../../config/database');

function createCustomerAdminModel(database = pool) {
  function whereClause(q) {
    return q ? 'WHERE u.role = \'member\' AND CONCAT_WS(\' \', u.full_name, u.email, u.phone) LIKE ?' : "WHERE u.role = 'member'";
  }

  async function list({ q = '', page = 1, limit = 20 } = {}) {
    const where = whereClause(q);
    const params = q ? [`%${q}%`] : [];
    const [countRows] = await database.execute(`SELECT COUNT(*) AS totalItems FROM users u ${where}`, params);
    const [rows] = await database.execute(
      `SELECT CAST(u.id AS CHAR) AS id, u.full_name AS fullName, u.email, u.phone,
        u.account_status AS accountStatus, u.email_verified_at AS emailVerifiedAt, u.created_at AS createdAt,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orderCount,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.order_status = 'delivered') AS completedOrderCount,
        (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.user_id = u.id AND o.order_status = 'delivered') AS completedSpend,
        (SELECT COUNT(*) FROM support_conversations c WHERE c.user_id = u.id) AS supportConversationCount,
        (SELECT MAX(o.placed_at) FROM orders o WHERE o.user_id = u.id) AS lastOrderAt
       FROM users u ${where}
       ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    const totalItems = Number(countRows[0]?.totalItems || 0);
    return {
      customers: rows.map((row) => ({
        ...row,
        orderCount: Number(row.orderCount),
        completedOrderCount: Number(row.completedOrderCount),
        completedSpend: String(row.completedSpend ?? '0'),
        supportConversationCount: Number(row.supportConversationCount),
      })),
      meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
    };
  }

  async function get(userId) {
    const [customers] = await database.execute(
      `SELECT CAST(u.id AS CHAR) AS id, u.full_name AS fullName, u.email, u.phone,
        u.account_status AS accountStatus, u.email_verified_at AS emailVerifiedAt, u.created_at AS createdAt,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orderCount,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.order_status = 'delivered') AS completedOrderCount,
        (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.user_id = u.id AND o.order_status = 'delivered') AS completedSpend,
        (SELECT COUNT(*) FROM support_conversations c WHERE c.user_id = u.id) AS supportConversationCount
       FROM users u WHERE u.id = ? AND u.role = 'member' LIMIT 1`, [userId],
    );
    if (!customers[0]) return null;
    const customer = customers[0];
    const [orders] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, order_number AS orderNumber, order_status AS status,
        payment_method AS paymentMethod, total_amount AS totalAmount, placed_at AS placedAt
       FROM orders WHERE user_id = ? ORDER BY placed_at DESC, id DESC LIMIT 20`, [userId],
    );
    return {
      ...customer,
      orderCount: Number(customer.orderCount),
      completedOrderCount: Number(customer.completedOrderCount),
      completedSpend: String(customer.completedSpend ?? '0'),
      supportConversationCount: Number(customer.supportConversationCount),
      orders,
    };
  }

  return { get, list };
}

module.exports = { createCustomerAdminModel };
