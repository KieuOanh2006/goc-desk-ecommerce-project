// Local checks use read-only HTTP requests and a rolled-back support transaction.
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../src/config/database');
const app = require('../src/app');
const { getMigrations } = require('./migrate-database');
const { pages: expectedFrontendPages } = require('./build-frontend');
const { createCustomerActivityModel } = require('../src/modules/customer-activity/customer-activity.model');
const { createSupportRequestsModel } = require('../src/modules/support-requests/support-requests.model');

function bindModelTransactionsTo(connection) {
  return {
    execute: connection.execute.bind(connection),
    getConnection: async () => ({
      beginTransaction: async () => {},
      commit: async () => {},
      execute: connection.execute.bind(connection),
      release: () => {},
      rollback: async () => {},
    }),
  };
}

async function checkVerifiedReviewWorkflow(connection) {
  const model = createCustomerActivityModel(bindModelTransactionsTo(connection));
  const [admins] = await connection.execute(
    "SELECT id FROM users WHERE role = 'admin' AND account_status = 'active' ORDER BY id LIMIT 1",
  );
  const [products] = await connection.execute(
    `SELECT p.id AS productId, p.slug, p.name AS productName, pv.id AS variantId,
      pv.sku, pv.color_name AS colorName, pv.price
     FROM products p JOIN product_variants pv ON pv.product_id = p.id
     WHERE p.status = 'active' AND pv.status = 'active' ORDER BY p.id, pv.id LIMIT 1`,
  );
  assert.ok(admins[0], 'an active Admin account is required for the local review test');
  assert.ok(products[0], 'an active product variant is required for the local review test');

  const suffix = crypto.randomUUID();
  const email = `qa-review-${suffix}@example.test`;
  const deliveredOrderNumber = `QA${Date.now()}${crypto.randomBytes(4).toString('hex')}`;
  const cancelledOrderNumber = `${deliveredOrderNumber}C`;
  await connection.beginTransaction();
  try {
    const [memberInsert] = await connection.execute(
      `INSERT INTO users (full_name, email, password_hash, role, account_status, email_verified_at)
       VALUES (?, ?, 'local-acceptance-no-login', 'member', 'active', CURRENT_TIMESTAMP)`,
      ['Local QA Review', email],
    );
    const memberId = String(memberInsert.insertId);
    const makeOrder = async (orderNumber, status) => {
      const [result] = await connection.execute(
        `INSERT INTO orders (user_id, order_number, order_status, payment_method, customer_name,
          customer_email, customer_phone, shipping_address_line, shipping_district, shipping_province,
          subtotal_amount, shipping_fee_amount, total_amount)
         VALUES (?, ?, ?, 'cod', 'Local QA', ?, '0900000000', 'Rollback test', 'QA District',
          'QA Province', ?, 0, ?)`,
        [memberId, orderNumber, status, email, products[0].price, products[0].price],
      );
      const [item] = await connection.execute(
        `INSERT INTO order_items (order_id, product_id, variant_id, product_name_snapshot,
          sku_snapshot, color_name_snapshot, unit_price_snapshot, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [result.insertId, products[0].productId, products[0].variantId, products[0].productName,
          products[0].sku, products[0].colorName, products[0].price, products[0].price],
      );
      return String(item.insertId);
    };

    const deliveredItemId = await makeOrder(deliveredOrderNumber, 'delivered');
    const cancelledItemId = await makeOrder(cancelledOrderNumber, 'cancelled');
    await connection.execute(
      "UPDATE loyalty_rules SET parameters = JSON_OBJECT('points', 7), is_active = TRUE WHERE code = 'review_bonus'",
    );

    const eligible = await model.getReviewEligibility(memberId, products[0].slug);
    assert.equal(eligible.eligible, true);
    assert.ok(eligible.orderItems.some((item) => item.id === deliveredItemId));

    const review = await model.createReview(memberId, products[0].slug, {
      orderItemId: deliveredItemId, rating: 5, title: 'Local acceptance', comment: 'Verified purchase workflow.',
    });
    assert.equal(review.moderationStatus, 'pending');
    assert.equal(review.bonusPoints, 7);
    assert.equal((await model.listReviews(products[0].slug)).reviews.some((item) => item.id === review.id), false);
    assert.equal((await model.createReview(memberId, products[0].slug, {
      orderItemId: cancelledItemId, rating: 4, title: 'Invalid order', comment: 'Not delivered.',
    })).error, 'PURCHASE_REQUIRED');

    const rejected = await model.moderateReview(review.id, admins[0].id, {
      moderationStatus: 'rejected', rejectionReason: 'Local QA rejection cycle.',
    });
    assert.equal(rejected.moderationStatus, 'rejected');
    assert.equal((await model.getReviewEligibility(memberId, products[0].slug)).review.rejectionReason,
      'Local QA rejection cycle.');
    await connection.execute(
      "UPDATE loyalty_rules SET parameters = JSON_OBJECT('points', 9), is_active = TRUE WHERE code = 'review_bonus'",
    );
    const resubmitted = await model.createReview(memberId, products[0].slug, {
      orderItemId: deliveredItemId, rating: 5, title: 'Resubmitted', comment: 'The original bonus remains snapshotted.',
    });
    assert.equal(resubmitted.id, review.id);
    assert.equal(resubmitted.resubmitted, true);
    assert.equal(resubmitted.bonusPoints, 7);

    const approved = await model.moderateReview(review.id, admins[0].id, { moderationStatus: 'approved' });
    const duplicateApproval = await model.moderateReview(review.id, admins[0].id, { moderationStatus: 'approved' });
    assert.equal(approved.awardedPoints, 7);
    assert.equal(duplicateApproval.awardedPoints, 0);
    assert.equal((await model.createReview(memberId, products[0].slug, {
      orderItemId: deliveredItemId, rating: 5, title: 'Duplicate', comment: 'Must be rejected.',
    })).error, 'REVIEW_ALREADY_EXISTS');

    const [ledger] = await connection.execute(
      "SELECT COUNT(*) AS total FROM point_transactions WHERE review_id = ? AND transaction_type = 'review_bonus'",
      [review.id],
    );
    assert.equal(Number(ledger[0].total), 1);
    const [balance] = await connection.execute('SELECT points_balance FROM users WHERE id = ?', [memberId]);
    assert.equal(Number(balance[0].points_balance), 7);
    const publicReviews = await model.listReviews(products[0].slug);
    assert.equal(publicReviews.reviews.some((item) => item.id === review.id && item.verifiedPurchase), true);
  } finally {
    await connection.rollback();
  }

  const [remaining] = await connection.execute('SELECT id FROM users WHERE email = ?', [email]);
  assert.equal(remaining.length, 0);
  console.log('PASS real MySQL delivered-order review, rejection/resubmission, immutable bonus snapshot, one-time award, public verification and rollback');
}

async function main() {
  const server = http.createServer(app);
  let connection;
  try {
    const [ledger] = await pool.query('SELECT version, name, checksum FROM schema_migrations ORDER BY version');
    const migrations = getMigrations();
    assert.deepEqual(ledger.map(({ version, name, checksum }) => ({ version, name, checksum })),
      migrations.map(({ version, name, checksum }) => ({ version, name, checksum })));
    console.log(`PASS migration ledger: ${ledger.length} versions and checksums`);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const endpoints = ['health', 'health/db', 'products', 'categories', 'brands', 'use-cases',
      'article-categories', 'articles', 'contents', 'shipping-rates', 'studio/rooms',
      'studio/furniture-assets', 'studio/product-models'];
    for (const endpoint of endpoints) {
      const response = await fetch(`${base}/api/${endpoint}`);
      assert.equal(response.status, 200, endpoint);
      assert.equal((await response.json()).success, true, endpoint);
      console.log(`PASS GET /api/${endpoint}`);
    }
    const pages = fs.readdirSync(path.resolve(__dirname, '../dist/public')).filter((file) => file.endsWith('.html'));
    assert.deepEqual(pages.sort(), [...expectedFrontendPages].sort());
    for (const page of pages) {
      const response = await fetch(`${base}/${page}`);
      assert.equal(response.status, 200, page);
      assert.match(response.headers.get('content-type'), /text\/html/);
    }
    console.log(`PASS ${pages.length} built HTML pages over HTTP`);
    for (const asset of ['js/layout.js', 'js/support-chat-widget.js', 'css/support-chat-widget.css']) {
      const response = await fetch(`${base}/${asset}`);
      assert.equal(response.status, 200, asset);
      assert.match(response.headers.get('content-type') || '', asset.endsWith('.css') ? /text\/css/ : /javascript/);
    }
    console.log('PASS shared layout and storefront chat assets over HTTP');
    for (const resource of ['backend/.env', '.env', 'backend/README.md', 'package.json', 'migrations/001_initial_schema.sql']) {
      assert.equal((await fetch(`${base}/${resource}`)).status, 404, resource);
    }
    console.log('PASS private files return 404');
    for (const endpoint of ['admin/products', 'admin/orders', 'admin/customers', 'admin/dashboard', 'admin/support-requests', 'admin/support/live/sessions', 'cart', 'orders', 'studio/setups', 'support/conversations']) {
      assert.equal((await fetch(`${base}/api/${endpoint}`)).status, 401, endpoint);
    }
    console.log('PASS protected APIs reject guests');
    assert.equal((await fetch(`${base}/api/support/live/sessions/00000000-0000-4000-8000-000000000001`)).status, 404);
    console.log('PASS guest chat requires the session token');
    connection = await pool.getConnection();
    const input = { contactName: 'Local QA', contactEmail: 'local-qa@example.test',
      message: 'Local acceptance transaction rollback check.', idempotencyKey: crypto.randomUUID() };
    await connection.beginTransaction();
    const model = createSupportRequestsModel(connection);
    const created = await model.create(input);
    assert.ok(created.id);
    const replay = await model.create(input);
    assert.equal(replay.id, created.id);
    assert.equal(replay.replayed, true);
    assert.equal((await model.create({ ...input, message: 'Different local acceptance message.' })).error, 'IDEMPOTENCY_KEY_REUSED');
    const [rows] = await connection.execute('SELECT privacy_consent_at FROM support_requests WHERE id = ?', [created.id]);
    assert.ok(rows[0].privacy_consent_at);
    await connection.rollback();
    const [remaining] = await connection.execute('SELECT id FROM support_requests WHERE request_idempotency_key = ?', [input.idempotencyKey]);
    assert.equal(remaining.length, 0);
    console.log('PASS real MySQL support creation, consent, replay, conflict and rollback; no QA row retained');
    await checkVerifiedReviewWorkflow(connection);
  } finally {
    if (connection) { await connection.rollback(); connection.release(); }
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
}

main().catch((error) => { console.error(error.code || error.message); process.exitCode = 1; });
