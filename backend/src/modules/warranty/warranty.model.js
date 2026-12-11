const pool = require('../../config/database');

function createWarrantyModel(database = pool) {
  async function lookup(serialNumber) {
    const [rows] = await database.execute(
      `SELECT s.delivered_at, s.warranty_expires_at,
        oi.product_name_snapshot AS product_name, oi.color_name_snapshot AS color_name,
        CASE WHEN s.delivered_at IS NULL THEN 'not_activated'
             WHEN s.warranty_expires_at >= CURRENT_TIMESTAMP THEN 'active'
             ELSE 'expired' END AS warranty_status
       FROM order_item_serials s
       JOIN order_items oi ON oi.id = s.order_item_id
       JOIN orders o ON o.id = s.order_id
       WHERE s.serial_number = ? LIMIT 1`,
      [serialNumber],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      productName: row.product_name,
      colorName: row.color_name,
      status: row.warranty_status,
      activatedAt: row.delivered_at,
      expiresAt: row.warranty_expires_at,
    };
  }

  async function listOrderSerials(orderId) {
    const [rows] = await database.execute(
      `SELECT CAST(oi.id AS CHAR) AS orderItemId, oi.product_name_snapshot AS productName,
        oi.sku_snapshot AS sku, oi.color_name_snapshot AS colorName, oi.quantity,
        oi.warranty_months_snapshot AS warrantyMonths,
        (SELECT COALESCE(JSON_ARRAYAGG(serial_number), JSON_ARRAY())
         FROM order_item_serials WHERE order_item_id = oi.id) AS serialNumbers
       FROM order_items oi
       WHERE oi.order_id = ?
       ORDER BY oi.id ASC`,
      [orderId],
    );
    return rows.map((row) => ({
      orderItemId: String(row.orderItemId),
      productName: row.productName,
      sku: row.sku,
      colorName: row.colorName,
      quantity: Number(row.quantity),
      warrantyMonths: Number(row.warrantyMonths),
      serialNumbers: Array.isArray(row.serialNumbers) ? row.serialNumbers : JSON.parse(row.serialNumbers || '[]'),
    }));
  }

  async function assignOrderSerials(orderId, actorUserId, assignments) {
    const connection = await database.getConnection();
    let transactionStarted = false;
    try {
      await connection.beginTransaction();
      transactionStarted = true;
      const [orders] = await connection.execute(
        'SELECT order_status FROM orders WHERE id = ? LIMIT 1 FOR UPDATE', [orderId],
      );
      if (!orders[0]) { await connection.rollback(); transactionStarted = false; return { error: 'ORDER_NOT_FOUND' }; }
      if (orders[0].order_status !== 'preparing') {
        await connection.rollback(); transactionStarted = false; return { error: 'ORDER_NOT_PREPARING' };
      }
      const [items] = await connection.execute(
        `SELECT id, product_id, quantity, warranty_months_snapshot
         FROM order_items WHERE order_id = ? ORDER BY id ASC FOR UPDATE`, [orderId],
      );
      const assignmentsById = new Map(assignments.map((item) => [String(item.orderItemId), item.serialNumbers]));
      if (items.length !== assignments.length || items.some((item) => !assignmentsById.has(String(item.id)))) {
        await connection.rollback(); transactionStarted = false; return { error: 'ORDER_ITEMS_MISMATCH' };
      }
      for (const item of items) {
        if (assignmentsById.get(String(item.id)).length !== Number(item.quantity)) {
          await connection.rollback(); transactionStarted = false; return { error: 'SERIAL_COUNT_MISMATCH' };
        }
      }

      await connection.execute('DELETE FROM order_item_serials WHERE order_id = ? AND delivered_at IS NULL', [orderId]);
      for (const item of items) {
        const serials = assignmentsById.get(String(item.id));
        for (const [index, serialNumber] of serials.entries()) {
          await connection.execute(
            `INSERT INTO order_item_serials
              (order_id, order_item_id, product_id, unit_number, serial_number,
               warranty_months_snapshot, assigned_by_user_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [orderId, item.id, item.product_id, index + 1, serialNumber, item.warranty_months_snapshot, actorUserId],
          );
        }
      }
      await connection.commit();
      transactionStarted = false;
      return { orderId: String(orderId), assignedUnits: assignments.reduce((sum, item) => sum + item.serialNumbers.length, 0) };
    } catch (error) {
      if (transactionStarted) await connection.rollback().catch(() => {});
      if (error.code === 'ER_DUP_ENTRY') return { error: 'SERIAL_ALREADY_ASSIGNED' };
      throw error;
    } finally { connection.release(); }
  }

  return { assignOrderSerials, listOrderSerials, lookup };
}

module.exports = { createWarrantyModel };
