process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
const { errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createDashboardModel } = require('../src/modules/admin/dashboard.model');
const { createDashboardRouter } = require('../src/modules/admin/dashboard.routes');

function authenticate(req, _res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(Object.assign(new Error('unauthenticated'), { statusCode: 401, code: 'UNAUTHENTICATED' }));
  req.auth = { user: { id: '1', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, router, callback) {
  const app = express(); app.use('/api/admin/dashboard', router); app.use(notFoundHandler); app.use(errorHandler);
  const server = http.createServer(app); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback(`http://127.0.0.1:${server.address().port}`);
}

test('dashboard counts only completed orders as revenue and returns real query rows', async () => {
  const calls = [];
  const database = { execute: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes('AS completed_revenue') && sql.includes('FROM orders WHERE')) return [[{
      order_count: 4, completed_count: 2, completed_revenue: '180000.00', active_count: 1,
    }]];
    if (sql.includes('AS customer_total')) return [[{ customer_total: 8, customer_new: 2 }]];
    if (sql.includes('FROM order_items oi')) return [[{ product_id: '7', product_name: 'Đèn bàn', units_sold: '3', gross_item_sales: '95000.00' }]];
    if (sql.includes('GROUP BY DATE(placed_at)')) return [[{ date: '2026-11-28', completed_revenue: '180000.00', order_count: 4, active_count: 1 }]];
    if (sql.includes('AS orderNumber')) return [[{ id: '15', orderNumber: 'GD123', status: 'confirmed', customerName: 'Member', totalAmount: '200000.00', placedAt: '2026-11-28T12:00:00.000Z' }]];
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const data = await createDashboardModel(database).overview('2026-11-01', '2026-11-30');
  assert.deepEqual(data.metrics, {
    completedRevenue: '180000.00', orders: 4, completedOrders: 2, activeOrders: 1, activeCustomers: 8, newCustomers: 2,
  });
  assert.equal(data.bestSellers[0].unitsSold, 3);
  assert.equal(data.daily[0].orders, 4);
  assert.equal(data.activeOrderList[0].orderNumber, 'GD123');
  assert.ok(calls.every((call) => !call.params || call.params[0] === '2026-11-01'));
  assert.match(calls[0].sql, /order_status = 'delivered'/);
});

test('dashboard API is Admin-only and validates calendar dates and range length', async (t) => {
  const router = createDashboardRouter({ model: { overview: async (from, to) => ({ from, to, metrics: {} }) }, authenticate });
  await withApi(t, router, async (base) => {
    const denied = await fetch(base + '/api/admin/dashboard?from=2026-11-01&to=2026-11-30', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(denied.status, 403);
    const invalidDate = await fetch(base + '/api/admin/dashboard?from=2026-02-30&to=2026-03-01', { headers: { 'x-test-role': 'admin' } });
    assert.equal(invalidDate.status, 422);
    const tooLong = await fetch(base + '/api/admin/dashboard?from=2024-01-01&to=2026-11-30', { headers: { 'x-test-role': 'admin' } });
    assert.equal(tooLong.status, 422);
    const ok = await fetch(base + '/api/admin/dashboard?from=2026-11-01&to=2026-11-30', { headers: { 'x-test-role': 'admin' } });
    assert.equal(ok.status, 200);
  });
});
