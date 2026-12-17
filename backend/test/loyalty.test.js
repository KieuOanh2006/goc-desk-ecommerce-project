process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createLoyaltyController } = require('../src/modules/loyalty/loyalty.controller');
const { createLoyaltyRouter } = require('../src/modules/loyalty/loyalty.routes');
const { createLoyaltyAdminRouter } = require('../src/modules/loyalty/loyalty-admin.routes');
const { createLoyaltyModel } = require('../src/modules/loyalty/loyalty.model');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '7', role, accountStatus: 'active', emailVerifiedAt: '2026-11-24T00:00:00.000Z' } };
  return next();
}

function createService(overrides = {}) {
  return {
    overview: async () => ({ pointsBalance: '100', tier: null }),
    listTransactions: async () => [],
    listRedemptions: async () => [],
    listMyVouchers: async () => [],
    listTiers: async () => [],
    listRewards: async () => [],
    listRules: async () => [{ code: 'order_earn_rate', parameters: { spendPerPoint: 10000 } }],
    listAdminRules: async () => [{ code: 'review_bonus', parameters: { points: 5 }, isActive: true }],
    updateRule: async (code, parameters) => ({ code, parameters }),
    redeem: async () => ({ id: '5' }),
    listAdminRedemptions: async () => [],
    listAdminTiers: async () => [],
    createTier: async (tier) => ({ id: '11', ...tier }),
    updateTier: async (id, patch) => ({ id, ...patch }),
    fulfillRedemption: async (id) => ({ id, status: 'fulfilled' }),
    ...overrides,
  };
}

async function withLoyaltyApi(t, service, callback) {
  const controller = createLoyaltyController(service);
  const app = express();
  app.use(express.json());
  app.use('/api/loyalty', createLoyaltyRouter({ controller, authenticate }));
  app.use('/api/admin/loyalty', createLoyaltyAdminRouter({ controller, authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return callback('http://127.0.0.1:' + server.address().port);
}

test('public loyalty rules are readable while member data requires a verified member session', async (t) => {
  await withLoyaltyApi(t, createService(), async (baseUrl) => {
    const rules = await fetch(baseUrl + '/api/loyalty/rules');
    assert.equal(rules.status, 200);
    assert.equal((await rules.json()).data.rules[0].code, 'order_earn_rate');

    const guest = await fetch(baseUrl + '/api/loyalty/me');
    assert.equal(guest.status, 401);
    const member = await fetch(baseUrl + '/api/loyalty/me', { headers: { 'x-test-role': 'member' } });
    assert.equal(member.status, 200);
  });
});

test('member voucher wallet is scoped to the signed-in member', async (t) => {
  const received = [];
  const service = createService({
    listMyVouchers: async (userId) => { received.push(userId); return [{ id: '22', code: 'GDLOCALREWARD5K' }]; },
  });
  await withLoyaltyApi(t, service, async (baseUrl) => {
    assert.equal((await fetch(baseUrl + '/api/loyalty/vouchers')).status, 401);

    const staff = await fetch(baseUrl + '/api/loyalty/vouchers', { headers: { 'x-test-role': 'admin' } });
    assert.equal(staff.status, 403);

    const member = await fetch(baseUrl + '/api/loyalty/vouchers', { headers: { 'x-test-role': 'member' } });
    assert.equal(member.status, 200);
    assert.deepEqual((await member.json()).data.vouchers, [{ id: '22', code: 'GDLOCALREWARD5K' }]);
    assert.deepEqual(received, ['7']);
  });
});

test('only Admin can change a supported loyalty rule using trusted same-origin requests', async (t) => {
  let updates = 0;
  const service = createService({
    updateRule: async (code, parameters) => {
      updates += 1;
      return { code, parameters };
    },
  });
  await withLoyaltyApi(t, service, async (baseUrl) => {
    const denied = await fetch(baseUrl + '/api/admin/loyalty/rules/order_earn_rate', {
      method: 'PUT', headers: { 'x-test-role': 'order_support_staff' },
      body: JSON.stringify({ parameters: { spendPerPoint: 10000 } }),
    });
    assert.equal(denied.status, 403);

    const invalid = await fetch(baseUrl + '/api/admin/loyalty/rules/order_earn_rate', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'admin' },
      body: JSON.stringify({ parameters: { spendPerPoint: 0 } }),
    });
    assert.equal(invalid.status, 422);

    const saved = await fetch(baseUrl + '/api/admin/loyalty/rules/order_earn_rate', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'admin' },
      body: JSON.stringify({ parameters: { spendPerPoint: 12000 } }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).data.rule.parameters, { spendPerPoint: 12000 });
    assert.equal(updates, 1);
  });
});

test('Admin and order-support staff can list and fulfill pending reward redemptions', async (t) => {
  const service = createService({
    listAdminRedemptions: async (status) => [{ id: '22', status: status || 'pending' }],
    fulfillRedemption: async (id) => ({ id, status: 'fulfilled' }),
  });
  await withLoyaltyApi(t, service, async (baseUrl) => {
    const member = await fetch(baseUrl + '/api/admin/loyalty/redemptions?status=pending', {
      headers: { 'x-test-role': 'member' },
    });
    assert.equal(member.status, 403);

    const listed = await fetch(baseUrl + '/api/admin/loyalty/redemptions?status=pending', {
      headers: { 'x-test-role': 'order_support_staff' },
    });
    assert.equal(listed.status, 200);
    assert.deepEqual((await listed.json()).data.redemptions, [{ id: '22', status: 'pending' }]);

    const fulfilled = await fetch(baseUrl + '/api/admin/loyalty/redemptions/22/fulfillment', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'order_support_staff' },
      body: JSON.stringify({ status: 'fulfilled' }),
    });
    assert.equal(fulfilled.status, 200);
    assert.deepEqual((await fulfilled.json()).data.redemption, { id: '22', status: 'fulfilled' });

    const noteCannotBeIgnored = await fetch(baseUrl + '/api/admin/loyalty/redemptions/22/fulfillment', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'admin' },
      body: JSON.stringify({ status: 'fulfilled', fulfillmentNote: 'Đã giao' }),
    });
    assert.equal(noteCannotBeIgnored.status, 422);
  });
});

test('Admin can manage configured membership tiers without an API-supplied threshold default', async (t) => {
  const service = createService({
    listAdminTiers: async () => [{ id: '11', code: 'BRONZE', name: 'Bronze', tierRank: 1, qualifyingSpendThreshold: null, benefits: null, isActive: true }],
    createTier: async (input) => ({ id: '12', ...input }),
    updateTier: async (id, patch) => ({ id, code: 'BRONZE', ...patch }),
  });
  await withLoyaltyApi(t, service, async (baseUrl) => {
    const staff = await fetch(baseUrl + '/api/admin/loyalty/tiers', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(staff.status, 403);

    const list = await fetch(baseUrl + '/api/admin/loyalty/tiers', { headers: { 'x-test-role': 'admin' } });
    assert.equal(list.status, 200);
    assert.deepEqual((await list.json()).data.tiers[0], {
      id: '11', code: 'BRONZE', name: 'Bronze', tierRank: 1,
      qualifyingSpendThreshold: null, benefits: null, isActive: true,
    });

    const created = await fetch(baseUrl + '/api/admin/loyalty/tiers', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'admin' },
      body: JSON.stringify({ code: 'silver', name: 'Silver', tierRank: 2, qualifyingSpendThreshold: null, benefits: ['Ưu đãi'] }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual((await created.json()).data.tier, {
      id: '12', code: 'SILVER', name: 'Silver', description: null, tierRank: 2,
      qualifyingSpendThreshold: null, benefits: ['Ưu đãi'], isActive: true,
    });

    const updated = await fetch(baseUrl + '/api/admin/loyalty/tiers/11', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'admin' },
      body: JSON.stringify({ qualifyingSpendThreshold: 1500000, isActive: false }),
    });
    assert.equal(updated.status, 200);
    assert.deepEqual((await updated.json()).data.tier, {
      id: '11', code: 'BRONZE', qualifyingSpendThreshold: 1500000, isActive: false,
    });

    const invalid = await fetch(baseUrl + '/api/admin/loyalty/tiers', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'admin' },
      body: JSON.stringify({ code: 'GOLD', name: 'Gold', tierRank: 3, qualifyingSpendThreshold: -1 }),
    });
    assert.equal(invalid.status, 422);
  });
});

test('loyalty overview reads the ledger and uses the declared tier columns', async () => {
  let sql;
  const model = createLoyaltyModel({
    execute: async (query, values) => {
      sql = { query, values };
      return [[{
        id: '7', lifetime_qualifying_spend: '1200000.00', points_balance: '17',
        tier_name: 'Member', tier_description: 'Thành viên thân thiết', tier_benefits: '[\"Member price\"]',
      }], []];
    },
  });
  const overview = await model.getOverview('7');
  assert.match(sql.query, /t\.description AS tier_description/);
  assert.equal(overview.pointsBalance, '17');
  assert.deepEqual(overview.tier.benefits, ['Member price']);
  assert.equal(overview.tier.description, 'Thành viên thân thiết');
});

test('member voucher model filters by member, issue state and expiry', async () => {
  let query;
  let values;
  const model = createLoyaltyModel({
    execute: async (sql, params) => {
      query = sql;
      values = params;
      return [[{
        id: '22', status: 'available', expires_at: null, valid_until: '2027-12-15 00:00:00',
        code: 'GDLOCALREWARD5K', name: 'Voucher thành viên', description: 'Giảm 5.000đ',
        discount_type: 'fixed', discount_value: '5000.00', minimum_order_amount: '100000.00', maximum_discount_amount: '5000.00',
      }], []];
    },
  });
  const vouchers = await model.listMyVouchers('7');
  assert.match(query, /uv\.user_id = \?/);
  assert.match(query, /uv\.status = 'available'/);
  assert.match(query, /v\.valid_until >= CURRENT_TIMESTAMP/);
  assert.deepEqual(values, ['7']);
  assert.deepEqual(vouchers, [{
    id: '22', code: 'GDLOCALREWARD5K', name: 'Voucher thành viên', description: 'Giảm 5.000đ',
    status: 'available', discountType: 'fixed', discountValue: '5000.00', minimumOrderAmount: '100000.00',
    maximumDiscountAmount: '5000.00', expiresAt: '2027-12-15 00:00:00',
  }]);
});

test('public reward listings never disclose a voucher redemption code', async () => {
  let query;
  const model = createLoyaltyModel({
    execute: async (sql) => {
      query = sql;
      return [[{
        id: '3', name: 'Voucher thành viên', description: 'Đổi điểm để nhận voucher.', reward_type: 'voucher',
        points_cost: '20', voucher_id: '9', valid_until: '2027-12-15 00:00:00',
      }], []];
    },
  });
  const rewards = await model.listRewards();
  assert.match(query, /v\.valid_until/);
  assert.doesNotMatch(query, /v\.code/);
  assert.deepEqual(rewards, [{
    id: '3', name: 'Voucher thành viên', description: 'Đổi điểm để nhận voucher.',
    type: 'voucher', pointsCost: '20', expiresAt: '2027-12-15 00:00:00',
  }]);
});

test('Admin tier model keeps nullable thresholds and updates existing configured fields', async () => {
  const statements = [];
  let updated = false;
  const connection = {
    async beginTransaction() {},
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.includes('WHERE id = ? LIMIT 1 FOR UPDATE')) return [[{
        id: '11', code: 'BRONZE', name: 'Bronze', tier_rank: 1,
        description: 'Mô tả hạng', qualifying_spend_threshold: null, benefits: null, is_active: 1,
      }], []];
      if (sql.startsWith('UPDATE membership_tiers')) { updated = true; return [{ affectedRows: 1 }, []]; }
      if (sql.includes('FROM membership_tiers WHERE id = ? LIMIT 1')) return [[{
        id: '11', code: 'BRONZE', name: 'Bronze Plus', tier_rank: 2,
        qualifying_spend_threshold: '1500000.00', benefits: '["Ưu đãi"]', is_active: 0,
      }], []];
      return [{ affectedRows: 1 }, []];
    },
    async commit() {},
    async rollback() {},
    release() {},
  };
  const model = createLoyaltyModel({
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.includes('FROM membership_tiers ORDER BY')) return [[{
        id: '11', code: 'BRONZE', name: 'Bronze', tier_rank: 1,
        qualifying_spend_threshold: null, benefits: null, is_active: 1,
      }], []];
      if (sql.startsWith('INSERT INTO membership_tiers')) return [{ insertId: '12' }, []];
      return [[], []];
    },
    async getConnection() { return connection; },
  });

  const tiers = await model.listAdminTiers();
  assert.equal(tiers[0].qualifyingSpendThreshold, null);
  const created = await model.createTier({
    code: 'SILVER', name: 'Silver', tierRank: 2, qualifyingSpendThreshold: null,
    benefits: ['Member price'], isActive: true,
  });
  const createCall = statements.find(({ sql }) => sql.startsWith('INSERT INTO membership_tiers'));
  assert.equal(createCall.params[4], null);
  assert.equal(createCall.params[5], '["Member price"]');
  assert.equal(created.qualifyingSpendThreshold, null);

  const changed = await model.updateTier('11', {
    name: 'Bronze Plus', tierRank: 2, qualifyingSpendThreshold: 1500000, benefits: ['Ưu đãi'], isActive: false,
  });
  assert.equal(updated, true);
  assert.equal(changed.qualifyingSpendThreshold, '1500000.00');
  assert.deepEqual(changed.benefits, ['Ưu đãi']);
  assert.equal(changed.isActive, false);
});

test('voucher reward exchange issues its user voucher and debits the ledger in one transaction', async () => {
  const statements = [];
  const connection = {
    beginTransaction: async () => statements.push('BEGIN'),
    execute: async (sql, values) => {
      statements.push({ sql, values });
      if (sql.includes('FROM users')) return [[{ id: '7' }], []];
      if (sql.includes('FROM rewards r')) return [[{
        id: '3', name: 'Ưu đãi', voucher_id: '9', points_cost: '50',
        voucher_code: 'MEMBER50', valid_until: '2027-01-01 00:00:00',
      }], []];
      if (sql.includes('AS balance')) return [[{ balance: '100' }], []];
      if (sql.includes('INSERT INTO reward_redemptions')) return [{ insertId: '22' }, []];
      return [{ affectedRows: 1 }, []];
    },
    commit: async () => statements.push('COMMIT'),
    rollback: async () => statements.push('ROLLBACK'),
    release: () => statements.push('RELEASE'),
  };
  const model = createLoyaltyModel({ getConnection: async () => connection });
  const result = await model.redeem('7', '3');
  assert.equal(result.voucherCode, 'MEMBER50');
  assert.equal(result.pointsSpent, '50');
  assert.equal(statements.some((entry) => typeof entry === 'object' && entry.sql.includes('INSERT INTO user_vouchers')), true);
  assert.equal(statements.some((entry) => typeof entry === 'object' && entry.sql.includes('INSERT INTO point_transactions')), true);
  assert.equal(statements.includes('COMMIT'), true);
  assert.equal(statements.includes('ROLLBACK'), false);
  assert.equal(statements.at(-1), 'RELEASE');
});

test('staff fulfillment commits the existing reward-redemption state without changing points', async () => {
  const statements = [];
  const connection = {
    beginTransaction: async () => statements.push('BEGIN'),
    execute: async (sql, params) => {
      statements.push({ sql, params });
      if (sql.includes('SELECT id, status FROM reward_redemptions')) return [[{ id: '22', status: 'pending' }], []];
      if (sql.includes('SELECT fulfilled_at FROM reward_redemptions')) return [[{ fulfilled_at: '2026-12-02 12:00:00' }], []];
      return [{ affectedRows: 1 }, []];
    },
    commit: async () => statements.push('COMMIT'),
    rollback: async () => statements.push('ROLLBACK'),
    release: () => statements.push('RELEASE'),
  };
  const model = createLoyaltyModel({ getConnection: async () => connection });

  const result = await model.fulfillRedemption('22');
  assert.deepEqual(result, { id: '22', status: 'fulfilled', fulfilledAt: '2026-12-02 12:00:00' });
  assert.equal(statements.some((entry) => typeof entry === 'object' && entry.sql.includes("SET status = 'fulfilled'")), true);
  assert.equal(statements.some((entry) => typeof entry === 'object' && entry.sql.includes('point_transactions')), false);
  assert.equal(statements.includes('COMMIT'), true);
  assert.equal(statements.includes('ROLLBACK'), false);
});
