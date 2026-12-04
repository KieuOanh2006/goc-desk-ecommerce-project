const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createCustomerAdminRouter } = require('../src/modules/customers/customer-admin.routes');
const { createCustomerAdminModel } = require('../src/modules/customers/customer-admin.model');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '2', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, router, callback) {
  const app = express(); app.use('/api/admin/customers', router); app.use(notFoundHandler); app.use(errorHandler);
  const server = http.createServer(app); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback(`http://127.0.0.1:${server.address().port}`);
}

test('customer list aggregates only real member accounts and completed-order spend', async () => {
  const calls = [];
  const database = { execute: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT COUNT(*)')) return [[{ totalItems: 1 }]];
    if (sql.includes('FROM users u') && sql.includes('LIMIT ? OFFSET ?')) return [[{
      id: '17', fullName: 'Lê An', email: 'an@example.test', phone: '0900000000', accountStatus: 'active',
      emailVerifiedAt: null, createdAt: '2026-11-20T00:00:00.000Z', orderCount: 3, completedOrderCount: 1,
      completedSpend: '250000.00', supportConversationCount: 2, lastOrderAt: null,
    }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  } };
  const result = await createCustomerAdminModel(database).list({ q: 'an', page: 1, limit: 20 });
  assert.equal(result.meta.totalItems, 1);
  assert.equal(result.customers[0].completedSpend, '250000.00');
  assert.equal(result.customers[0].completedOrderCount, 1);
  assert.match(calls[0].sql, /u\.role = 'member'/);
  assert.match(calls[1].sql, /order_status = 'delivered'/);
  assert.deepEqual(calls[0].params, ['%an%']);
  assert.deepEqual(calls[1].params, ['%an%', 20, 0]);
});

test('customer detail returns recent order snapshots without exposing address data', async () => {
  const calls = [];
  const database = { execute: async (sql, params) => {
    calls.push(sql);
    if (sql.includes('FROM users u WHERE u.id')) return [[{
      id: '17', fullName: 'Lê An', email: 'an@example.test', phone: null, accountStatus: 'active',
      emailVerifiedAt: null, createdAt: '2026-11-20T00:00:00.000Z', orderCount: 1,
      completedOrderCount: 1, completedSpend: '250000.00', supportConversationCount: 2,
    }]];
    if (sql.includes('FROM orders WHERE user_id')) return [[{
      id: '21', orderNumber: 'GD-21', status: 'delivered', paymentMethod: 'cod', totalAmount: '250000.00', placedAt: '2026-11-25T00:00:00.000Z',
    }]];
    throw new Error(`Unexpected SQL: ${sql}`);
  } };
  const customer = await createCustomerAdminModel(database).get('17');
  assert.equal(customer.id, '17');
  assert.equal(customer.orders[0].orderNumber, 'GD-21');
  assert.ok(calls.every((sql) => !sql.includes('shipping_address')));
  assert.equal(await createCustomerAdminModel({ execute: async () => [[]] }).get('404'), null);
});

test('admin and support staff can read customer records; members cannot and pagination is bounded', async (t) => {
  const model = {
    list: async (query) => ({ customers: [], meta: { ...query, totalItems: 0, totalPages: 0 } }),
    get: async (id) => ({ id, fullName: 'Lê An', orders: [] }),
  };
  const router = createCustomerAdminRouter({ model, authenticate });
  await withApi(t, router, async (base) => {
    assert.equal((await fetch(base + '/api/admin/customers')).status, 401);
    assert.equal((await fetch(base + '/api/admin/customers', { headers: { 'x-test-role': 'member' } })).status, 403);
    assert.equal((await fetch(base + '/api/admin/customers?limit=101', { headers: { 'x-test-role': 'admin' } })).status, 422);
    const allowed = await fetch(base + '/api/admin/customers?q=an&page=2&limit=10', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(allowed.status, 200);
    assert.deepEqual((await allowed.json()).data.meta, { q: 'an', page: 2, limit: 10, totalItems: 0, totalPages: 0 });
    assert.equal((await fetch(base + '/api/admin/customers/17', { headers: { 'x-test-role': 'admin' } })).status, 200);
  });
});
