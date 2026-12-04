const pool = require('../../config/database');

function createDashboardModel(database = pool) {
  async function overview(from, to) {
    const [ordersRows] = await database.execute(
      `SELECT COUNT(*) AS order_count,
        SUM(CASE WHEN order_status = 'delivered' THEN 1 ELSE 0 END) AS completed_count,
        SUM(CASE WHEN order_status = 'delivered' THEN total_amount ELSE 0 END) AS completed_revenue,
        SUM(CASE WHEN order_status IN ('pending_confirmation', 'confirmed', 'preparing', 'shipped') THEN 1 ELSE 0 END) AS active_count
       FROM orders WHERE placed_at >= ? AND placed_at < DATE_ADD(?, INTERVAL 1 DAY)`, [from, to],
    );
    const [customersRows] = await database.execute(
      `SELECT COUNT(*) AS customer_total,
        SUM(CASE WHEN created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY) THEN 1 ELSE 0 END) AS customer_new
       FROM users WHERE role = 'member' AND account_status = 'active'`, [from, to],
    );
    const [bestSellerRows] = await database.execute(
      `SELECT oi.product_id, oi.product_name_snapshot AS product_name,
        SUM(oi.quantity) AS units_sold, SUM(oi.line_total) AS gross_item_sales
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.order_status = 'delivered' AND o.placed_at >= ? AND o.placed_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY oi.product_id, oi.product_name_snapshot
       ORDER BY units_sold DESC, gross_item_sales DESC, product_name ASC LIMIT 10`, [from, to],
    );
    const [dailyRows] = await database.execute(
      `SELECT DATE(placed_at) AS date,
        SUM(CASE WHEN order_status = 'delivered' THEN total_amount ELSE 0 END) AS completed_revenue,
        COUNT(*) AS order_count,
        SUM(CASE WHEN order_status IN ('pending_confirmation', 'confirmed', 'preparing', 'shipped') THEN 1 ELSE 0 END) AS active_count
       FROM orders WHERE placed_at >= ? AND placed_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE(placed_at) ORDER BY DATE(placed_at) ASC`, [from, to],
    );
    const [activeRows] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, order_number AS orderNumber, order_status AS status,
        customer_name AS customerName, total_amount AS totalAmount, placed_at AS placedAt
       FROM orders WHERE order_status IN ('pending_confirmation', 'confirmed', 'preparing', 'shipped')
       ORDER BY placed_at DESC, id DESC LIMIT 10`,
    );
    const orders = ordersRows[0] || {};
    const customers = customersRows[0] || {};
    return {
      from,
      to,
      metrics: {
        completedRevenue: String(orders.completed_revenue || '0.00'),
        orders: Number(orders.order_count || 0),
        completedOrders: Number(orders.completed_count || 0),
        activeOrders: Number(orders.active_count || 0),
        activeCustomers: Number(customers.customer_total || 0),
        newCustomers: Number(customers.customer_new || 0),
      },
      bestSellers: bestSellerRows.map((row) => ({
        productId: row.product_id == null ? null : String(row.product_id), productName: row.product_name,
        unitsSold: Number(row.units_sold || 0), grossItemSales: String(row.gross_item_sales || '0.00'),
      })),
      daily: dailyRows.map((row) => ({
        date: row.date, completedRevenue: String(row.completed_revenue || '0.00'),
        orders: Number(row.order_count || 0), activeOrders: Number(row.active_count || 0),
      })),
      activeOrderList: activeRows.map((row) => ({
        id: row.id, orderNumber: row.orderNumber, status: row.status, customerName: row.customerName,
        totalAmount: String(row.totalAmount), placedAt: row.placedAt,
      })),
    };
  }
  return { overview };
}

module.exports = { createDashboardModel };
