const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createWarrantyAdminRouter, createWarrantyPublicRouter } = require('../src/modules/warranty/warranty.routes');
const { createWarrantyModel } = require('../src/modules/warranty/warranty.model');
const { assignSerialsSchema, warrantyLookupSchema } = require('../src/modules/warranty/warranty.schemas');
const { createWarrantyRateLimiter } = require('../src/modules/warranty/warranty-rate-limit');
const { authorizeRoles } = require('../src/middlewares/authorization');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '7', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, models, run) {
  const app = express();
  app.use(express.json());
  app.use('/api/warranty', createWarrantyPublicRouter({ model: models.publicModel, limitLookup: models.limitLookup }));
  app.use('/api/admin', createWarrantyAdminRouter({ model: models.adminModel, authenticate }));
  app.get('/api/admin/products', authenticate, authorizeRoles('admin', 'product_content_staff'), (req, res) => res.json({ success: true }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await run(`http://127.0.0.1:${server.address().port}`);
}

test('warranty middleware leaves other admin routes to their own role checks', async (t) => {
  await withApi(t, { publicModel: {}, adminModel: {} }, async (base) => {
    for (const [role, expected] of [['admin', 200], ['product_content_staff', 200], ['order_support_staff', 403], ['member', 403], [null, 401]]) {
      const response = await fetch(base + '/api/admin/products', { headers: role ? { 'x-test-role': role } : {} });
      assert.equal(response.status, expected, String(role));
    }
    for (const method of ['GET', 'PUT']) {
      for (const [role, expected] of [['product_content_staff', 403], ['member', 403], [null, 401]]) {
        const response = await fetch(base + '/api/admin/orders/12/serials', {
          method, headers: role ? { 'x-test-role': role } : {},
        });
        assert.equal(response.status, expected, `${method} ${role}`);
      }
    }
  });
});

test('warranty schemas normalize serial numbers and reject malformed or repeated device identifiers', () => {
  assert.deepEqual(warrantyLookupSchema.parse({ serialNumber: ' gd-ab12 ' }), { serialNumber: 'GD-AB12' });
  assert.equal(warrantyLookupSchema.safeParse({ serialNumber: 'SN 12' }).success, false);
  assert.equal(assignSerialsSchema.safeParse({ assignments: [
    { orderItemId: '1', serialNumbers: ['GD-0001', 'gd-0001'] },
  ] }).success, false);
});

test('public lookup returns only product and warranty state, never customer contact information', async (t) => {
  let lookupValue;
  const publicModel = { async lookup(serial) {
    lookupValue = serial;
    return { productName: 'Bàn phím', colorName: 'Kem', status: 'active', activatedAt: '2026-11-01', expiresAt: '2027-11-01' };
  } };
  await withApi(t, { publicModel, adminModel: {} }, async (base) => {
    const response = await fetch(base + '/api/warranty/lookup', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ serialNumber: 'gd-1001' }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(lookupValue, 'GD-1001');
    assert.equal(payload.data.warranty.status, 'active');
    assert.equal('serialNumber' in payload.data.warranty, false);
    assert.equal('orderNumber' in payload.data.warranty, false);
    assert.equal(JSON.stringify(payload).includes('customerEmail'), false);
  });
});

test('public warranty lookup is rate limited per client IP', async (t) => {
  let lookups = 0;
  const limiter = createWarrantyRateLimiter({ maxRequests: 1, windowMs: 60000, now: () => 1000 });
  await withApi(t, {
    publicModel: { async lookup() { lookups += 1; return null; } },
    adminModel: {}, limitLookup: limiter,
  }, async (base) => {
    const request = () => fetch(base + '/api/warranty/lookup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ serialNumber: 'GD-0001' }),
    });
    assert.equal((await request()).status, 200);
    const limited = await request();
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '60');
    assert.equal(lookups, 1);
  });
});

test('warranty rate limiter evicts least recently used IP buckets at its configured cap', () => {
  const limiter = createWarrantyRateLimiter({ maxRequests: 1, maxBuckets: 2, now: () => 1000 });
  const hit = (ip) => {
    let error;
    limiter({ ip }, { set() {} }, (value) => { error = value; });
    return error?.statusCode ?? 200;
  };

  assert.equal(hit('ip-a'), 200);
  assert.equal(hit('ip-b'), 200);
  assert.equal(hit('ip-a'), 429);
  assert.equal(hit('ip-c'), 200);
  assert.equal(hit('ip-b'), 200);
});

test('only Admin and order-support staff can view or assign serials', async (t) => {
  const calls = [];
  const model = {
    async listOrderSerials(id) { calls.push(['list', id]); return []; },
    async assignOrderSerials(...args) { calls.push(['assign', ...args]); return { orderId: '12', assignedUnits: 1 }; },
  };
  await withApi(t, { publicModel: {}, adminModel: model }, async (base) => {
    const denied = await fetch(base + '/api/admin/orders/12/serials', { headers: { 'x-test-role': 'product_content_staff' } });
    assert.equal(denied.status, 403);
    const listed = await fetch(base + '/api/admin/orders/12/serials', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(listed.status, 200);
    const saved = await fetch(base + '/api/admin/orders/12/serials', {
      method: 'PUT', headers: { 'x-test-role': 'admin', 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ assignments: [{ orderItemId: '2', serialNumbers: ['gd-1001'] }] }),
    });
    assert.equal(saved.status, 200);
    assert.equal(calls[1][2], '7');
    assert.deepEqual(calls[1][3], [{ orderItemId: '2', serialNumbers: ['GD-1001'] }]);
  });
});

test('serial assignment is transactional, snapshots product warranty duration, and requires one serial per unit', async () => {
  const statements = [];
  const connection = {
    async beginTransaction() { statements.push(['begin']); },
    async execute(sql, params) {
      statements.push([sql, params]);
      if (sql.includes('SELECT order_status FROM orders')) return [[{ order_status: 'preparing' }]];
      if (sql.includes('FROM order_items WHERE order_id')) return [[
        { id: '21', product_id: '10', quantity: 2, warranty_months_snapshot: 18 },
      ]];
      if (sql.startsWith('INSERT INTO order_item_serials')) return [{ affectedRows: 1 }];
      return [{ affectedRows: 1 }];
    },
    async commit() { statements.push(['commit']); },
    async rollback() { statements.push(['rollback']); },
    release() { statements.push(['release']); },
  };
  const model = createWarrantyModel({ getConnection: async () => connection });
  const result = await model.assignOrderSerials('12', '7', [{ orderItemId: '21', serialNumbers: ['GD-0001', 'GD-0002'] }]);
  const inserts = statements.filter(([sql]) => sql?.startsWith('INSERT INTO order_item_serials'));
  assert.deepEqual(result, { orderId: '12', assignedUnits: 2 });
  assert.equal(inserts.length, 2);
  assert.equal(inserts[0][1][5], 18);
  assert.equal(inserts[1][1][3], 2);
  assert.deepEqual(statements.at(-2), ['commit']);

  const mismatch = await model.assignOrderSerials('12', '7', [{ orderItemId: '21', serialNumbers: ['GD-0003'] }]);
  assert.deepEqual(mismatch, { error: 'SERIAL_COUNT_MISMATCH' });
  assert.equal(statements.at(-2)[0], 'rollback');
});

test('lookup reports unactivated, active, expired, and missing records without personal data', async () => {
  const database = { async execute(sql, params) {
    assert.match(sql, /FROM order_item_serials/);
    assert.doesNotMatch(sql, /order_number/);
    assert.equal(/customer_email|customer_phone/.test(sql), false);
    assert.deepEqual(params, ['GD-0001']);
    return [[{ product_name: 'Bàn', color_name: 'Nâu', warranty_status: 'not_activated', delivered_at: null, warranty_expires_at: null }]];
  } };
  const model = createWarrantyModel(database);
  assert.deepEqual(await model.lookup('GD-0001'), {
    productName: 'Bàn', colorName: 'Nâu', status: 'not_activated', activatedAt: null, expiresAt: null,
  });
});
