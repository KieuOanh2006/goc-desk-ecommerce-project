process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createCartModel } = require('../src/modules/cart/cart.model');
const { createCartRouter } = require('../src/modules/cart/cart.routes');
const { createOrdersModel } = require('../src/modules/orders/orders.model');
const { createOrdersController } = require('../src/modules/orders/orders.controller');
const { createOrdersRouter } = require('../src/modules/orders/orders.routes');
const { createOrdersAdminRouter } = require('../src/modules/orders/orders-admin.routes');
const { createOrdersService } = require('../src/modules/orders/orders.service');
const { createCommerceRouter } = require('../src/modules/commerce/commerce.routes');
const { createCommerceAdminRouter } = require('../src/modules/commerce/commerce-admin.routes');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '5', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, mount, callback) {
  const app = express();
  app.use(express.json());
  mount(app);
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback(`http://127.0.0.1:${server.address().port}`);
}

test('member cart merges guest quantities transactionally and rolls back stock failures', async () => {
  const writes = [];
  const connection = {
    beginTransaction: async () => { writes.push('begin'); },
    commit: async () => { writes.push('commit'); },
    rollback: async () => { writes.push('rollback'); },
    release: () => { writes.push('release'); },
    execute: async (sql, params) => {
      if (sql.includes('SELECT id FROM users')) return [[{ id: '5' }]];
      if (sql.includes('FROM product_variants pv JOIN products p')) return [[{ id: params[0], stock_quantity: 5 }]];
      if (sql.includes('SELECT quantity FROM cart_items')) return [[{ quantity: 2 }]];
      if (sql.includes('INSERT INTO cart_items')) { writes.push({ quantity: params[2] }); return [{ affectedRows: 1 }]; }
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const database = { getConnection: async () => connection };
  const model = createCartModel(database);
  assert.deepEqual(await model.merge('5', [{ variantId: '10', quantity: 1 }]), { ok: true });
  assert.deepEqual(writes, ['begin', { quantity: 3 }, 'commit', 'release']);

  writes.length = 0;
  connection.execute = async (sql, params) => {
    if (sql.includes('SELECT id FROM users')) return [[{ id: '5' }]];
    if (sql.includes('FROM product_variants pv JOIN products p')) return [[{ id: params[0], stock_quantity: 2 }]];
    if (sql.includes('SELECT quantity FROM cart_items')) return [[{ quantity: 2 }]];
    throw new Error('Unexpected SQL: ' + sql);
  };
  const failed = await model.merge('5', [{ variantId: '10', quantity: 1 }]);
  assert.equal(failed.error, 'INSUFFICIENT_STOCK');
  assert.deepEqual(writes, ['begin', 'rollback', 'release']);
});

test('cart API rejects non-members, untrusted writes, and invalid variant input', async (t) => {
  const model = { list: async () => ({ items: [], subtotal: '0.00', totalQuantity: 0 }) };
  await withApi(t, (app) => app.use('/api/cart', createCartRouter({ model, authenticate })), async (base) => {
    assert.equal((await fetch(base + '/api/cart')).status, 401);
    const staff = await fetch(base + '/api/cart', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(staff.status, 403);
    const badOrigin = await fetch(base + '/api/cart/items', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: 'https://untrusted.example' },
      body: JSON.stringify({ variantId: '1', quantity: 1 }),
    });
    assert.equal(badOrigin.status, 403);
    const invalid = await fetch(base + '/api/cart/items', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ variantId: '01', quantity: 1 }),
    });
    assert.equal(invalid.status, 422);
  });
});

test('cart voucher preview is member-only and delegates the checked amount to the server', async (t) => {
  const calls = [];
  const model = { list: async () => ({ items: [], subtotal: '0.00', totalQuantity: 0 }) };
  const ordersModel = {
    previewVoucher: async (...args) => {
      calls.push(args);
      return {
        subtotalAmount: '150000.00', voucherDiscountAmount: '5000.00', payableSubtotalAmount: '145000.00',
        voucher: { code: 'GDLOCALREWARD5K', name: 'Voucher thành viên' },
      };
    },
  };
  await withApi(t, (app) => app.use('/api/cart', createCartRouter({ model, ordersModel, authenticate })), async (base) => {
    assert.equal((await fetch(base + '/api/cart/voucher-preview', { method: 'POST' })).status, 401);

    const staff = await fetch(base + '/api/cart/voucher-preview', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'order_support_staff' },
      body: JSON.stringify({ voucherCode: 'GDLOCALREWARD5K' }),
    });
    assert.equal(staff.status, 403);

    const invalid = await fetch(base + '/api/cart/voucher-preview', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ voucherCode: ' ' }),
    });
    assert.equal(invalid.status, 422);

    const badOrigin = await fetch(base + '/api/cart/voucher-preview', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: 'https://untrusted.example' },
      body: JSON.stringify({ voucherCode: 'GDLOCALREWARD5K' }),
    });
    assert.equal(badOrigin.status, 403);

    const accepted = await fetch(base + '/api/cart/voucher-preview', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ voucherCode: ' GDLOCALREWARD5K ' }),
    });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).data.preview.payableSubtotalAmount, '145000.00');
    assert.deepEqual(calls, [['5', 'GDLOCALREWARD5K']]);
  });
});

test('voucher preview uses current cart prices and enforces issued-voucher ownership', async () => {
  const statements = [];
  let issued = true;
  const database = {
    execute: async (sql, params) => {
      statements.push({ sql, params });
      if (sql.includes('SELECT id FROM users')) return [[{ id: '5' }], []];
      if (sql.includes('FROM cart_items ci')) return [[{
        quantity: 2, stock_quantity: 4, variant_status: 'active', product_status: 'active', unit_price: '75000.00',
      }], []];
      if (sql.includes('FROM vouchers WHERE code')) return [[{
        id: '9', code: 'GDLOCALREWARD5K', name: 'Voucher thành viên', discount_type: 'fixed', discount_value: '5000.00',
        minimum_order_amount: '100000.00', maximum_discount_amount: '5000.00', total_usage_limit: 1000,
        per_user_usage_limit: 1, is_public: 0, status: 'active',
      }], []];
      if (sql.includes('COUNT(*) AS usage_count FROM voucher_usages WHERE')) return [[{ usage_count: 0 }], []];
      if (sql.includes('COUNT(*) AS usage_count FROM voucher_usages vu')) return [[{ usage_count: 0 }], []];
      if (sql.includes('FROM user_vouchers')) return [issued ? [{ id: '88', expires_at: null }] : [], []];
      throw new Error('Unexpected SQL: ' + sql + ' params=' + JSON.stringify(params));
    },
  };
  const model = createOrdersModel(database);
  const preview = await model.previewVoucher('5', 'gDlocalreward5k');
  assert.deepEqual(preview, {
    subtotalAmount: '150000.00', voucherDiscountAmount: '5000.00', payableSubtotalAmount: '145000.00',
    voucher: { code: 'GDLOCALREWARD5K', name: 'Voucher thành viên' },
  });
  assert.equal(statements.every(({ sql }) => !/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)), true);
  assert.equal(statements.find(({ sql }) => sql.includes('FROM cart_items ci')).params[0], '5');

  issued = false;
  assert.deepEqual(await model.previewVoucher('5', 'GDLOCALREWARD5K'), { error: 'VOUCHER_NOT_ISSUED' });
});

test('checkout quote applies sale price, voucher, redemption cap, and shipping in order', async () => {
  const calls = [];
  const database = {
    execute: async (sql, params) => {
      calls.push(sql);
      if (sql.includes('SELECT id, email FROM users')) return [[{ id: '5', email: 'member@example.com' }]];
      if (sql.includes('FROM cart_items ci')) return [[{
        variant_id: '10', product_id: '20', quantity: 2, sku: 'GD-10', color_name: 'Gỗ', color_hex: '#987654',
        variant_status: 'active', stock_quantity: 5, product_name: 'Bàn', product_slug: 'ban', product_status: 'active', unit_price: '4500.00',
      }]];
      if (sql.includes('FROM shipping_rates')) return [[{ id: '3', region_code: 'HCM', region_name: 'TP. Hồ Chí Minh', shipping_fee: '50.00' }]];
      if (sql.includes('FROM vouchers WHERE code')) return [[{
        id: '7', code: 'GIAM10', name: 'Giảm 10%', discount_type: 'percent', discount_value: '10.00', minimum_order_amount: '0.00',
        maximum_discount_amount: null, total_usage_limit: null, per_user_usage_limit: null, is_public: 1, status: 'active',
      }]];
      if (sql.includes('COUNT(*) AS usage_count FROM voucher_usages WHERE')) return [[{ usage_count: 0 }]];
      if (sql.includes('FROM loyalty_rules')) return [[
        { code: 'order_earn_rate', parameters: { spendPerPoint: 10000 } },
        { code: 'point_discount_value', parameters: { discountPerPoint: 100 } },
        { code: 'redemption_cap', parameters: { percent: 10 } },
      ]];
      if (sql.includes('SUM(points_delta)')) return [[{ balance: '100' }]];
      if (sql.includes('INSERT INTO checkout_quotes')) return [{ affectedRows: 1 }];
      throw new Error('Unexpected SQL: ' + sql + ' params=' + JSON.stringify(params));
    },
  };
  const model = createOrdersModel(database);
  const quote = await model.quote('5', { shippingRateId: '3', voucherCode: 'giam10', pointsToRedeem: 3 });
  assert.equal(quote.subtotalAmount, '9000.00');
  assert.equal(quote.voucherDiscountAmount, '900.00');
  assert.equal(quote.pointsDiscountAmount, '300.00');
  assert.equal(quote.maxPointsToRedeem, '8');
  assert.equal(quote.totalAmount, '7850.00');
  assert.ok(calls.some((sql) => sql.includes('(pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP)')));
});

test('orders API scopes member access and Admin status changes carry notes', async (t) => {
  const received = [];
  const controllerModel = {
    quote: async () => ({}), createOrder: async () => ({}), listMine: async (userId) => [{ userId }],
    getMine: async () => ({ id: '9' }), cancelOrder: async () => ({ id: '9' }),
    listAdmin: async () => [], updateStatus: async (...args) => { received.push(args); return { id: args[0], status: args[1] }; },
  };
  const service = createOrdersService({ model: controllerModel });
  const controller = createOrdersController(service);
  const memberRouter = createOrdersRouter({ controller, authenticate });
  const adminRouter = createOrdersAdminRouter({ controller, authenticate });
  await withApi(t, (app) => { app.use('/api/orders', memberRouter); app.use('/api/admin/orders', adminRouter); }, async (base) => {
    const list = await fetch(base + '/api/orders', { headers: { 'x-test-role': 'member' } });
    assert.equal(list.status, 200);
    assert.deepEqual((await list.json()).data.orders, [{ userId: '5' }]);
    const denied = await fetch(base + '/api/admin/orders');
    assert.equal(denied.status, 401);
    const update = await fetch(base + '/api/admin/orders/9/status', {
      method: 'PATCH', headers: { 'content-type': 'application/json', 'x-test-role': 'order_support_staff', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ status: 'confirmed', note: 'Đã gọi xác nhận' }),
    });
    assert.equal(update.status, 200);
    assert.deepEqual(received, [['9', 'confirmed', '5', 'Đã gọi xác nhận']]);
    const invalid = await fetch(base + '/api/admin/orders/9/status', {
      method: 'PATCH', headers: { 'content-type': 'application/json', 'x-test-role': 'order_support_staff', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ status: 'paid' }),
    });
    assert.equal(invalid.status, 422);
  });
});

test('public shipping API returns configured rates and commerce writes require Admin', async (t) => {
  const rate = { id: '3', regionCode: 'HCM', regionName: 'TP. Hồ Chí Minh', shippingFee: '50000.00', isActive: true };
  const model = {
    listShippingRates: async (publicOnly) => publicOnly ? [rate] : [rate],
    listPublicVouchers: async () => [{ id: '8', code: 'GDLOCAL10', isPublic: true }],
    createShippingRate: async (input) => ({ id: '4', ...input, isActive: true }),
    updateShippingRate: async () => rate,
    listVouchers: async () => [], createVoucher: async (input) => ({ id: '2', ...input }), updateVoucher: async () => null,
    listRewards: async () => [], createReward: async (input) => ({ id: '2', ...input }), updateReward: async () => null,
  };
  const publicRouter = createCommerceRouter({ model });
  const adminRouter = createCommerceAdminRouter({ model, authenticate });
  await withApi(t, (app) => { app.use('/api', publicRouter); app.use('/api/admin/commerce', adminRouter); }, async (base) => {
    const publicRates = await fetch(base + '/api/shipping-rates');
    assert.equal(publicRates.status, 200);
    assert.deepEqual((await publicRates.json()).data.shippingRates, [rate]);
    const publicVouchers = await fetch(base + '/api/vouchers');
    assert.equal(publicVouchers.status, 200);
    assert.deepEqual((await publicVouchers.json()).data.vouchers, [{ id: '8', code: 'GDLOCAL10', isPublic: true }]);
    const denied = await fetch(base + '/api/admin/commerce/shipping-rates', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(denied.status, 403);
    const invalid = await fetch(base + '/api/admin/commerce/shipping-rates', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'admin', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ regionCode: 'HCM', regionName: 'HCM', shippingFee: -1, validFrom: null, validUntil: null }),
    });
    assert.equal(invalid.status, 422);
    const overDiscount = await fetch(base + '/api/admin/commerce/vouchers', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'admin', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({
        code: 'FULLPRICE', name: 'Giảm vượt mức', discountType: 'percent', discountValue: 101,
        minimumOrderAmount: 0, validFrom: '2026-11-29T00:00', validUntil: '2026-12-01T00:00', isPublic: true,
      }),
    });
    assert.equal(overDiscount.status, 422);
  });
});
