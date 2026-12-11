const assert = require('node:assert/strict');
const test = require('node:test');
const { createOrdersModel, shippingRateMatchesAddress } = require('../src/modules/orders/orders.model');
const { createOrdersService } = require('../src/modules/orders/orders.service');
const { createOrderSchema } = require('../src/modules/orders/orders.schemas');

test('shipping destination matching normalizes equivalent Vietnamese administrative prefixes', () => {
  assert.equal(shippingRateMatchesAddress(
    { region_code: 'HCM', region_name: 'Thành phố Hồ Chí Minh' },
    { province: 'TP. Hồ Chí Minh' },
  ), true);
});

test('fallback shipping rate is accepted only when no specific active rate matches the address', () => {
  const fallback = { id: '4', region_code: 'OTHER', region_name: 'Tỉnh thành khác' };
  assert.equal(shippingRateMatchesAddress(fallback, { province: 'Đà Nẵng' }, [fallback]), true);
  assert.equal(shippingRateMatchesAddress(fallback, { province: 'TP. Hồ Chí Minh' }, [
    fallback, { id: '3', region_code: 'HCM', region_name: 'Thành phố Hồ Chí Minh' },
  ]), false);
  assert.equal(shippingRateMatchesAddress(fallback, { province: 'Hà Nội' }, [
    fallback, { id: '5', region_code: 'HANOI', region_name: 'Hà Nội' },
  ]), false);
});

function makeCheckoutHarness({ shippingRegionName = 'Hồ Chí Minh', failOutbox = false } = {}) {
  const statements = [];
  let savedQuote;
  const item = {
    variant_id: '10', product_id: '20', quantity: 1, sku: 'GD-10', color_name: 'Đen', color_hex: '#000000',
    variant_status: 'active', stock_quantity: 5, product_name: 'Bàn làm việc', product_slug: 'ban-lam-viec',
    product_status: 'active', unit_price: '250000.00',
  };
  const rate = { id: '3', region_code: 'HCM', region_name: shippingRegionName, shipping_fee: '50000.00' };

  async function execute(sql, params = []) {
    statements.push({ sql, params });
    if (sql.includes('SELECT id, email FROM users')) return [[{ id: '5', email: 'member@example.test' }], []];
    if (sql.includes('SELECT id FROM users')) return [[{ id: '5' }], []];
    if (sql.includes('FROM cart_items ci')) return [[item], []];
    if (sql.includes('FROM shipping_rates')) return [[rate], []];
    if (sql.includes('FROM loyalty_rules')) return [[
      { code: 'order_earn_rate', parameters: { spendPerPoint: 10000 } },
      { code: 'point_discount_value', parameters: { discountPerPoint: 100 } },
      { code: 'redemption_cap', parameters: { percent: 10 } },
    ], []];
    if (sql.includes('SUM(points_delta)')) return [[{ balance: '0' }], []];
    if (sql.includes('FROM orders o LEFT JOIN checkout_quotes')) return [[], []];
    if (sql.includes('FROM checkout_quotes WHERE id = ?')) {
      return [[{ ...savedQuote, is_expired: 0 }], []];
    }
    if (sql.includes('INSERT INTO checkout_quotes')) {
      savedQuote = {
        id: params[0], user_id: params[1], request_hash: params[2],
        calculation_hash: params[3], quote_json: params[4],
      };
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('INSERT INTO orders')) return [{ insertId: '100' }, []];
    if (sql.includes('UPDATE product_variants')) return [{ affectedRows: 1 }, []];
    if (sql.includes('INSERT INTO order_confirmation_email_outbox') && failOutbox) {
      throw new Error('outbox insert failed');
    }
    return [{ affectedRows: 1 }, []];
  }

  const connection = {
    async beginTransaction() { statements.push({ event: 'begin' }); },
    execute,
    async commit() { statements.push({ event: 'commit' }); },
    async rollback() { statements.push({ event: 'rollback' }); },
    release() { statements.push({ event: 'release' }); },
  };
  const database = { execute, async getConnection() { return connection; } };
  const model = createOrdersModel(database, { createOrderNumber: () => 'GD-TEST-100' });
  const quoteInput = { shippingRateId: '3', pointsToRedeem: 0 };
  const address = {
    recipientName: 'Member Test', phone: '0901234567', addressLine: '12 Đường Nguyễn Huệ',
    ward: 'Bến Nghé', district: 'Quận 1', province: 'TP. Hồ Chí Minh',
  };
  return {
    statements,
    model,
    quoteInput,
    async quote() { return model.quote('5', quoteInput); },
    createInput: (quoteId) => ({
      ...quoteInput,
      quoteId,
      idempotencyKey: 'order-confirmation-test-key',
      address,
    }),
  };
}

test('checkout rejects a configured shipping rate that does not match the submitted destination', async () => {
  const harness = makeCheckoutHarness();
  const quote = await harness.quote();
  const result = await harness.model.createOrder('5', {
    ...harness.createInput(quote.quoteId),
    address: { ...harness.createInput(quote.quoteId).address, province: 'Đà Nẵng', district: 'Hải Châu', ward: 'Thạch Thang' },
  });

  assert.equal(result.error, 'SHIPPING_DESTINATION_UNMATCHED');
  assert.equal(harness.statements.some(({ sql }) => sql?.includes('INSERT INTO orders')), false);
  assert.equal(harness.statements.some(({ event }) => event === 'rollback'), true);
});

test('valid destination and confirmation outbox are committed in the same order transaction', async () => {
  const harness = makeCheckoutHarness();
  const quote = await harness.quote();
  const order = await harness.model.createOrder('5', harness.createInput(quote.quoteId));

  assert.equal(order.id, '100');
  assert.equal(harness.statements.some(({ sql }) => sql?.includes('INSERT INTO order_confirmation_email_outbox')), true);
  assert.ok(harness.statements.findIndex(({ sql }) => sql?.includes('INSERT INTO orders'))
    < harness.statements.findIndex(({ sql }) => sql?.includes('INSERT INTO order_confirmation_email_outbox')));
  assert.equal(harness.statements.some(({ event }) => event === 'commit'), true);
  assert.equal(harness.statements.some(({ event }) => event === 'rollback'), false);
});

test('checkout accepts an address without district and stores a null order snapshot', async () => {
  const harness = makeCheckoutHarness();
  const quote = await harness.quote();
  const input = harness.createInput(quote.quoteId);
  delete input.address.district;

  const parsed = createOrderSchema.safeParse(input);
  assert.equal(parsed.success, true);
  assert.equal(shippingRateMatchesAddress(
    { region_code: 'HCM', region_name: 'Thành phố Hồ Chí Minh' },
    parsed.data.address,
  ), true);

  const order = await harness.model.createOrder('5', parsed.data);
  const insert = harness.statements.find(({ sql }) => sql?.includes('INSERT INTO orders'));

  assert.equal(order.id, '100');
  assert.equal(insert.params[14], null);
  assert.equal(harness.statements.some(({ event }) => event === 'commit'), true);
});

test('confirmation outbox insert failure rolls back the order transaction', async () => {
  const harness = makeCheckoutHarness({ failOutbox: true });
  const quote = await harness.quote();

  await assert.rejects(harness.model.createOrder('5', harness.createInput(quote.quoteId)), /outbox insert failed/);
  assert.equal(harness.statements.some(({ event }) => event === 'commit'), false);
  assert.equal(harness.statements.some(({ event }) => event === 'rollback'), true);
});

test('confirmation outbox claim lease prevents concurrent and already-sent duplicate sends', async () => {
  const state = { status: 'pending', attempts: 0, claimToken: null };
  const connection = {
    async beginTransaction() {},
    async execute(sql, params) {
      if (sql.includes('FROM order_confirmation_email_outbox e')) return [[{
        id: '6', status: state.status, attempts: state.attempts,
        is_available: 1, lease_expired: state.status === 'sending' ? 0 : 1,
        customer_email: 'member@example.test', customer_name: 'Member', order_number: 'GD-100', total_amount: '300000.00',
      }], []];
      if (sql.includes('UPDATE order_confirmation_email_outbox')) {
        state.status = 'sending';
        state.attempts += 1;
        state.claimToken = params[0];
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes('FROM order_items WHERE order_id')) return [[{
        product_name_snapshot: 'Bàn', quantity: 1, line_total: '300000.00',
      }], []];
      throw new Error('Unexpected SQL: ' + sql);
    },
    async commit() {},
    async rollback() {},
    release() {},
  };
  const database = {
    async getConnection() { return connection; },
    async execute(sql, params) {
      if (sql.includes("SET status = 'sent'")) {
        assert.equal(params[1], state.claimToken);
        state.status = 'sent';
        return [{ affectedRows: 1 }, []];
      }
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const model = createOrdersModel(database);

  const claim = await model.claimOrderConfirmationEmail('100');
  assert.equal(claim.email, 'member@example.test');
  assert.equal(claim.attempt, 1);
  assert.ok(claim.claimToken);
  assert.equal(await model.claimOrderConfirmationEmail('100'), null);
  await model.markOrderConfirmationEmailSent('100', claim.claimToken);
  assert.equal(await model.claimOrderConfirmationEmail('100'), null);
  assert.equal(state.attempts, 1);
});

test('confirmation email failures keep a committed order successful and same-order retries are idempotent', async () => {
  let sendAttempts = 0;
  let claims = 0;
  let markedSent = false;
  const failed = [];
  const messages = [];
  const errors = [];
  const model = {
    async createOrder() {
      return { id: '100', orderNumber: 'GD-100', replayed: sendAttempts > 0 };
    },
    async claimOrderConfirmationEmail() {
      claims += 1;
      if (markedSent) return null;
      return {
        orderId: '100', email: 'member@example.test', fullName: 'Member', orderNumber: 'GD-100',
        totalAmount: '300000.00', items: [{ productName: 'Bàn', quantity: 1, lineTotal: '300000.00' }],
        attempt: claims, claimToken: `claim-${claims}`,
      };
    },
    async markOrderConfirmationEmailFailed(...args) { failed.push(args); },
    async markOrderConfirmationEmailSent() { markedSent = true; },
    async listRetryableOrderConfirmationIds() { return ['100']; },
  };
  const service = createOrdersService({
    model,
    mailer: {
      async sendOrderConfirmationEmail(message) {
        sendAttempts += 1;
        messages.push(message);
        if (sendAttempts === 1) throw Object.assign(new Error('private provider detail'), { code: 'SMTP_TEMPORARY' });
      },
    },
    logger: { error(...args) { errors.push(args); } },
  });

  const first = await service.createOrder('5', {});
  assert.equal(first.id, '100');
  assert.deepEqual(failed[0].slice(0, 3), ['100', 'claim-1', 'SMTP_TEMPORARY']);
  assert.equal(errors[0][1].orderId, '100');
  assert.equal(JSON.stringify(errors).includes('private provider detail'), false);

  await service.retryPendingConfirmationEmails();
  const replay = await service.createOrder('5', {});
  assert.equal(replay.replayed, true);
  assert.equal(sendAttempts, 2);
  assert.equal(messages[0].idempotencyKey, 'gocdesk/order-confirmation/100');
  assert.equal(messages[1].idempotencyKey, messages[0].idempotencyKey);

  await service.createOrder('5', {});
  assert.equal(sendAttempts, 2);
  assert.equal(claims, 4);
});

test('order confirmations do not use the default email provider in the Node test runner', async () => {
  let claims = 0;
  const service = createOrdersService({
    model: {
      createOrder: async () => ({ id: '100' }),
      claimOrderConfirmationEmail: async () => { claims += 1; return null; },
    },
  });

  const result = await service.createOrder('5', {});

  assert.equal(result.id, '100');
  assert.equal(claims, 0);
});

test('completing an order assigns the highest active tier whose configured threshold is reached', async () => {
  const statements = [];
  const connection = {
    async beginTransaction() {},
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.includes('SELECT * FROM orders')) return [[{
        id: '30', user_id: '5', order_status: 'shipped', points_redeemed: '0',
        order_earn_rate_snapshot: '10000', subtotal_amount: '100000.00', voucher_discount_amount: '0.00',
      }], []];
      if (sql.includes('FROM membership_tiers')) return [[{ id: '4' }], []];
      return [{ affectedRows: 1 }, []];
    },
    async commit() {},
    async rollback() {},
    release() {},
  };
  const model = createOrdersModel({ getConnection: async () => connection });

  const result = await model.updateStatus('30', 'delivered', '9');
  const tierSelection = statements.find(({ sql }) => sql.includes('FROM membership_tiers'));
  const tierAssignment = statements.find(({ sql }) => sql.includes('SET membership_tier_id'));
  const warrantyActivation = statements.find(({ sql }) => sql.includes('UPDATE order_item_serials'));
  assert.equal(result.status, 'delivered');
  assert.match(warrantyActivation.sql, /DATE_ADD\(CURRENT_TIMESTAMP, INTERVAL warranty_months_snapshot MONTH\)/);
  assert.match(tierSelection.sql, /qualifying_spend_threshold IS NOT NULL/);
  assert.match(tierSelection.sql, /ORDER BY tier_rank DESC/);
  assert.deepEqual(tierAssignment.params, ['4', '5']);
});

test('an order cannot be marked shipped until every purchased unit has a unique serial assignment', async () => {
  async function updateWithAssignedSerials(assignedUnits) {
    const statements = [];
    const connection = {
      async beginTransaction() {},
      async execute(sql, params) {
        statements.push({ sql, params });
        if (sql.includes('SELECT * FROM orders')) return [[{ id: '30', order_status: 'preparing', payment_method: 'cash_on_delivery', payment_status: 'not_required' }]];
        if (sql.includes('required_units')) return [[{ required_units: '2', assigned_units: String(assignedUnits) }]];
        return [{ affectedRows: 1 }];
      },
      async commit() { statements.push({ event: 'commit' }); },
      async rollback() { statements.push({ event: 'rollback' }); },
      release() {},
    };
    const model = createOrdersModel({ getConnection: async () => connection });
    return { result: await model.updateStatus('30', 'shipped', '9'), statements };
  }

  const incomplete = await updateWithAssignedSerials(1);
  assert.deepEqual(incomplete.result, { error: 'WARRANTY_SERIALS_REQUIRED' });
  assert.equal(incomplete.statements.some(({ sql }) => sql?.includes('UPDATE orders SET order_status')), false);
  assert.equal(incomplete.statements.some(({ event }) => event === 'rollback'), true);
  assert.equal(incomplete.statements.some(({ event }) => event === 'commit'), false);

  const complete = await updateWithAssignedSerials(2);
  const countQuery = complete.statements.find(({ sql }) => sql?.includes('required_units'));
  assert.deepEqual(countQuery.params, ['30', '30']);
  assert.doesNotMatch(countQuery.sql, /JOIN order_item_serials/);
  assert.equal(complete.result.status, 'shipped');
  assert.equal(complete.statements.some(({ sql }) => sql?.includes('UPDATE orders SET order_status')), true);
  assert.equal(complete.statements.some(({ event }) => event === 'commit'), true);
});
