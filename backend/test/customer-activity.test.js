const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const {
  createAdminReviewRouter,
  createMemberActivityRouter,
  createMemberProductActivityRouter,
  createProductReviewRouter,
} = require('../src/modules/customer-activity/customer-activity.routes');
const { createCustomerActivityModel } = require('../src/modules/customer-activity/customer-activity.model');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '7', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, models, callback) {
  const app = express();
  app.use(express.json());
  app.use('/api/products', createProductReviewRouter({ model: models.activity }));
  app.use('/api/products', createMemberProductActivityRouter({ model: models.activity, authenticate }));
  app.use('/api/users/me', createMemberActivityRouter({ model: models.activity, authenticate }));
  app.use('/api/admin/reviews', createAdminReviewRouter({ model: models.activity, authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback(`http://127.0.0.1:${server.address().port}`);
}

test('public reviews stay visible while only members can submit and only product staff can moderate', async (t) => {
  const calls = [];
  const activity = {
    listReviews: async (slug) => ({ count: 1, averageRating: 5, reviews: [{ id: '9', slug }] }),
    createReview: async (...args) => { calls.push(args); return { id: '10', rating: args[2].rating, moderationStatus: 'pending' }; },
    listAdminReviews: async (query) => ({ status: query.status, reviews: [] }),
    moderateReview: async (id, actor, body) => id === '11'
      ? { error: 'REVIEW_STATUS_CONFLICT', currentStatus: 'approved' }
      : ({ id, actor, moderationStatus: body.moderationStatus }),
    getReviewEligibility: async (userId, slug) => ({ userId, product: { slug }, eligible: false, orderItems: [], review: null, bonusPoints: 5 }),
  };
  await withApi(t, { activity }, async (base) => {
    const publicList = await fetch(base + '/api/products/desk-lamp/reviews');
    assert.equal(publicList.status, 200);
    assert.equal((await publicList.json()).data.count, 1);
    const guestSubmit = await fetch(base + '/api/products/desk-lamp/reviews', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ orderItemId: '51', rating: 5, comment: 'Đèn sáng dịu.' }),
    });
    assert.equal(guestSubmit.status, 401);
    const memberSubmit = await fetch(base + '/api/products/desk-lamp/reviews', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'member' },
      body: JSON.stringify({ orderItemId: '51', rating: 5, comment: 'Đèn sáng dịu.' }),
    });
    assert.equal(memberSubmit.status, 201);
    assert.equal(calls[0][0], '7');
    assert.equal(calls[0][1], 'desk-lamp');
    assert.equal(calls[0][2].orderItemId, '51');
    const eligibility = await fetch(base + '/api/users/me/reviews/desk-lamp', { headers: { 'x-test-role': 'member' } });
    assert.equal(eligibility.status, 200);
    assert.equal((await eligibility.json()).data.eligible, false);
    const denied = await fetch(base + '/api/admin/reviews', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(denied.status, 403);
    const allowed = await fetch(base + '/api/admin/reviews?status=pending&limit=10', { headers: { 'x-test-role': 'product_content_staff' } });
    assert.equal(allowed.status, 200);
    const staleModeration = await fetch(base + '/api/admin/reviews/11', {
      method: 'PATCH', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'product_content_staff' },
      body: JSON.stringify({ moderationStatus: 'rejected', rejectionReason: 'Stale review action.' }),
    });
    assert.equal(staleModeration.status, 409);
    assert.equal((await staleModeration.json()).error.code, 'REVIEW_STATUS_CONFLICT');
    const moderated = await fetch(base + '/api/admin/reviews/10', {
      method: 'PATCH', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'product_content_staff' },
      body: JSON.stringify({ moderationStatus: 'approved', adminResponse: 'Cảm ơn bạn.' }),
    });
    assert.equal(moderated.status, 200);
    const missingRejectionReason = await fetch(base + '/api/admin/reviews/10', {
      method: 'PATCH', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN, 'x-test-role': 'product_content_staff' },
      body: JSON.stringify({ moderationStatus: 'rejected' }),
    });
    assert.equal(missingRejectionReason.status, 422);
  });
});

test('member activity routes keep favorites and view history private and validate writes', async (t) => {
  const calls = [];
  const activity = {
    listFavorites: async (id) => { calls.push(['favorites', id]); return []; },
    listViewedProducts: async (id) => { calls.push(['views', id]); return []; },
    recordView: async (...args) => { calls.push(['record', ...args]); return { recorded: true }; },
    addFavorite: async (...args) => { calls.push(['favorite', ...args]); return { productSlug: args[1] }; },
    removeFavorite: async (...args) => { calls.push(['remove', ...args]); return { removed: true }; },
    clearViewedProducts: async (...args) => { calls.push(['clear', ...args]); return { deletedCount: 2 }; },
  };
  await withApi(t, { activity }, async (base) => {
    assert.equal((await fetch(base + '/api/users/me/favorites')).status, 401);
    const member = { 'x-test-role': 'member' };
    assert.equal((await fetch(base + '/api/users/me/favorites', { headers: member })).status, 200);
    const view = await fetch(base + '/api/products/desk-lamp/view', {
      method: 'POST', headers: { ...member, 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ variantId: '14' }),
    });
    assert.equal(view.status, 201);
    assert.deepEqual(calls.find((call) => call[0] === 'record'), ['record', '7', 'desk-lamp', '14']);
    const favorite = await fetch(base + '/api/users/me/favorites/desk-lamp', {
      method: 'POST', headers: { ...member, origin: process.env.CLIENT_ORIGIN },
    });
    assert.equal(favorite.status, 201);
    const removed = await fetch(base + '/api/users/me/favorites/desk-lamp', { method: 'DELETE', headers: { ...member, origin: process.env.CLIENT_ORIGIN } });
    assert.equal(removed.status, 200);
    const cleared = await fetch(base + '/api/users/me/viewed-products', { method: 'DELETE', headers: { ...member, origin: process.env.CLIENT_ORIGIN } });
    assert.equal(cleared.status, 200);
  });
});

test('view records are deduplicated per product variant for the documented time window', async () => {
  const seen = new Set();
  let insertCount = 0;
  const database = {
    async execute(sql, params) {
      if (sql.includes('SELECT p.id FROM products')) return [[{ id: '11' }]];
      if (sql.includes('SELECT id FROM product_variants')) return [[{ id: params[0] }]];
      if (sql.includes('FROM product_views') && sql.includes('DATE_SUB')) return [[seen.has(params[2]) ? { id: '21' } : undefined].filter(Boolean)];
      if (sql.includes('INSERT INTO product_views')) { insertCount += 1; seen.add(params[2]); return [{ insertId: 21 }]; }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const model = createCustomerActivityModel(database);
  assert.equal((await model.recordView('7', 'desk-lamp', '14')).recorded, true);
  assert.equal((await model.recordView('7', 'desk-lamp', '14')).recorded, false);
  assert.equal(insertCount, 1);
});

test('review submission checks the authenticated member, exact order item, and delivered status transactionally', async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async commit() { calls.push('commit'); },
    async rollback() { calls.push('rollback'); },
    release() { calls.push('release'); },
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('FROM products p WHERE p.slug')) return [[{ id: '21' }]];
      if (sql.includes('FROM order_items oi JOIN orders o')) return [[]];
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const model = createCustomerActivityModel({ getConnection: async () => connection });
  const result = await model.createReview('7', 'desk-lamp', { orderItemId: '51', rating: 5, comment: 'Ổn.' });
  assert.deepEqual(result, { error: 'PURCHASE_REQUIRED' });
  assert.equal(calls[0], 'begin');
  assert.deepEqual(calls[1].params, ['desk-lamp']);
  assert.match(calls[1].sql, /FOR UPDATE/);
  assert.match(calls[2].sql, /order_items/);
  assert.equal(calls.at(-2), 'rollback');
  assert.deepEqual(calls.slice(-1), ['release']);
});

test('review approval awards the snapshotted bonus once and uses a unique ledger entry', async () => {
  let balance = 0;
  let ledgerCreated = false;
  let moderationStatus = 'pending';
  const connection = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async execute(sql, params) {
      if (sql.includes('SELECT id, user_id, moderation_status')) {
        return [[{ id: '40', user_id: '7', moderation_status: moderationStatus, purchase_verified: 1, review_bonus_points: 5 }]];
      }
      if (sql.includes('UPDATE product_reviews SET moderation_status')) {
        moderationStatus = params[0]; return [{ affectedRows: 1 }];
      }
      if (sql.includes('INSERT IGNORE INTO point_transactions')) {
        if (ledgerCreated) return [{ affectedRows: 0 }];
        ledgerCreated = true; return [{ affectedRows: 1 }];
      }
      if (sql.includes('UPDATE users SET points_balance')) { balance += Number(params[0]); return [{ affectedRows: 1 }]; }
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const model = createCustomerActivityModel({ getConnection: async () => connection });
  const first = await model.moderateReview('40', '9', { moderationStatus: 'approved' });
  const second = await model.moderateReview('40', '9', { moderationStatus: 'approved' });
  const staleRejection = await model.moderateReview('40', '9', { moderationStatus: 'rejected', rejectionReason: 'Already approved.' });
  assert.equal(first.awardedPoints, 5);
  assert.equal(second.awardedPoints, 0);
  assert.equal(staleRejection.error, 'REVIEW_STATUS_CONFLICT');
  assert.equal(balance, 5);
});

test('review eligibility shows the snapshotted bonus after rejection even if the rule changed', async () => {
  const database = {
    async execute(sql) {
      if (sql.includes('SELECT p.id, p.name FROM products')) return [[{ id: '21', name: 'Desk lamp' }]];
      if (sql.includes('FROM order_items oi JOIN orders o')) return [[{ id: '51' }]];
      if (sql.includes('FROM product_reviews WHERE product_id')) return [[{
        id: '40', moderationStatus: 'rejected', rejectionReason: 'Please add more detail.',
        orderItemId: '51', reviewBonusPoints: '7',
      }]];
      if (sql.includes("FROM loyalty_rules WHERE code = 'review_bonus'")) return [[{ parameters: { points: 9 } }]];
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const model = createCustomerActivityModel(database);
  const eligibility = await model.getReviewEligibility('7', 'desk-lamp');
  assert.equal(eligibility.bonusPoints, 7);
  assert.equal(eligibility.review.reviewBonusPoints, '7');
});

test('Admin review pagination returns a cursor and detects older rows', async () => {
  let queryParams;
  const rows = [{ id: '12' }, { id: '11' }, { id: '10' }];
  const model = createCustomerActivityModel({
    async execute(_sql, params) { queryParams = params; return [rows]; },
  });
  const page = await model.listAdminReviews({ status: 'pending', limit: 2 });
  assert.deepEqual(queryParams, ['pending', 3]);
  assert.deepEqual(page.reviews, rows.slice(0, 2));
  assert.equal(page.hasMore, true);
  assert.equal(page.beforeId, '11');
});
