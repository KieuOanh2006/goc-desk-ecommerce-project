const assert = require('node:assert/strict');
const test = require('node:test');
const { createCommerceModel } = require('../src/modules/commerce/commerce.model');
const { shippingRateUpdateSchema, voucherUpdateSchema } = require('../src/modules/commerce/commerce.schemas');

function makeUpdateDatabase(table, current) {
  const statements = [];
  const connection = {
    async beginTransaction() { statements.push('begin'); },
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.includes('SELECT valid_from, valid_until FROM shipping_rates')) return [[current], []];
      if (sql.includes('SELECT discount_type, discount_value, valid_from, valid_until FROM vouchers')) return [[current], []];
      if (sql.startsWith('SELECT id, region_code')) return [[{
        id: '3', region_code: 'HCM', region_name: 'Hồ Chí Minh', shipping_fee: '50000.00', is_active: 1,
        valid_from: '2026-12-01 00:00:00', valid_until: '2026-12-05 00:00:00',
      }], []];
      if (sql.startsWith('SELECT id, code, name')) return [[{
        id: '7', code: 'GIAM10', name: 'Giảm 10%', description: null, discount_type: 'fixed', discount_value: '10.00',
        minimum_order_amount: '0.00', maximum_discount_amount: null, valid_from: '2026-12-01 00:00:00',
        valid_until: '2026-12-05 00:00:00', total_usage_limit: null, per_user_usage_limit: null, is_public: 1, status: 'active',
      }], []];
      return [{ affectedRows: 1 }, []];
    },
    async commit() { statements.push('commit'); },
    async rollback() { statements.push('rollback'); },
    release() { statements.push('release'); },
  };
  return {
    statements,
    model: createCommerceModel({
      async execute(sql, params) { return connection.execute(sql, params); },
      async getConnection() { return connection; },
    }),
  };
}

test('shipping-rate PATCH validates the effective range using the unchanged endpoint', async () => {
  const harness = makeUpdateDatabase('shipping_rates', {
    valid_from: new Date('2026-12-01T00:00:00'), valid_until: new Date('2026-12-05T00:00:00'),
  });
  const result = await harness.model.updateShippingRate('3', { validFrom: '2026-12-06 00:00:00' });

  assert.deepEqual(result, { error: 'INVALID_VALIDITY_RANGE' });
  assert.equal(harness.statements.some((entry) => typeof entry === 'object' && entry.sql.startsWith('UPDATE shipping_rates')), false);
  assert.equal(harness.statements.at(-2), 'rollback');
});

test('voucher PATCH validates the effective range using the unchanged endpoint', async () => {
  const harness = makeUpdateDatabase('vouchers', {
    discount_type: 'fixed', discount_value: '10.00',
    valid_from: new Date('2026-12-01T00:00:00'), valid_until: new Date('2026-12-05T00:00:00'),
  });
  const result = await harness.model.updateVoucher('7', { validFrom: '2026-12-06 00:00:00' });

  assert.deepEqual(result, { error: 'INVALID_VALIDITY_RANGE' });
  assert.equal(harness.statements.some((entry) => typeof entry === 'object' && entry.sql.startsWith('UPDATE vouchers')), false);
  assert.equal(harness.statements.at(-2), 'rollback');
});

test('commerce create methods reject inverted date ranges before writing', async () => {
  let writes = 0;
  const model = createCommerceModel({
    async execute() { writes += 1; return [{ insertId: 1 }, []]; },
  });
  const shipping = await model.createShippingRate({
    regionCode: 'HCM', regionName: 'Hồ Chí Minh', shippingFee: 50000,
    validFrom: '2026-12-06 00:00:00', validUntil: '2026-12-05 00:00:00',
  });
  const voucher = await model.createVoucher({
    code: 'GIAM10', name: 'Giảm', discountType: 'fixed', discountValue: 10000,
    minimumOrderAmount: 0, validFrom: '2026-12-06 00:00:00', validUntil: '2026-12-05 00:00:00', isPublic: true,
  });

  assert.deepEqual(shipping, { error: 'INVALID_VALIDITY_RANGE' });
  assert.deepEqual(voucher, { error: 'INVALID_VALIDITY_RANGE' });
  assert.equal(writes, 0);
});

test('PATCH schemas reject inverted ranges when both endpoints are supplied', () => {
  assert.equal(shippingRateUpdateSchema.safeParse({
    validFrom: '2026-12-06T00:00', validUntil: '2026-12-05T00:00',
  }).success, false);
  assert.equal(voucherUpdateSchema.safeParse({
    validFrom: '2026-12-06T00:00', validUntil: '2026-12-05T00:00',
  }).success, false);
});
