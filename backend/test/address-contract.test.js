const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { addressSchema } = require('../src/modules/users/user.schemas');
const { createUserModel } = require('../src/modules/users/user.model');
const { createOrderSchema } = require('../src/modules/orders/orders.schemas');

const projectRoot = path.resolve(__dirname, '../..');

function address() {
  return {
    recipientName: 'Nguyễn An',
    phone: '0901234567',
    addressLine: '12 Nguyễn Huệ',
    ward: 'Bàn Cờ',
    province: 'Hồ Chí Minh',
  };
}

test('account and checkout forms no longer collect district', () => {
  const accountHtml = fs.readFileSync(path.join(projectRoot, 'account.html'), 'utf8');
  const checkoutHtml = fs.readFileSync(path.join(projectRoot, 'checkout.html'), 'utf8');
  const accountScript = fs.readFileSync(path.join(projectRoot, 'js/account.js'), 'utf8');
  const checkoutScript = fs.readFileSync(path.join(projectRoot, 'js/checkout.js'), 'utf8');

  assert.doesNotMatch(accountHtml, /address-district|name="district"|quận\/huyện/i);
  assert.doesNotMatch(checkoutHtml, /name="district"|quận\/huyện/i);
  assert.doesNotMatch(accountScript, /address-district/);
  assert.doesNotMatch(checkoutScript, /form\.elements\.district|data\.get\('district'\)/);
});

test('saved address and checkout contracts accept missing district and retain legacy input support', () => {
  const currentAddress = address();
  assert.equal(addressSchema.safeParse(currentAddress).success, true);
  assert.equal(addressSchema.safeParse({ ...currentAddress, district: 'Quận 1' }).success, true);

  const checkout = createOrderSchema.safeParse({
    shippingRateId: '3',
    quoteId: '00000000-0000-4000-8000-000000000001',
    idempotencyKey: 'order-confirmation-test-key',
    address: currentAddress,
  });
  assert.equal(checkout.success, true);
});

test('new addresses store a null district while edits preserve a legacy district value', async () => {
  const statements = [];
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params = []) {
      statements.push({ sql, params });
      if (sql.startsWith('SELECT id FROM users')) return [[{ id: '5' }], []];
      if (sql.startsWith('SELECT id FROM user_addresses')) return [[{ id: params[0] }], []];
      if (sql.startsWith('INSERT INTO user_addresses')) return [{ insertId: '10' }, []];
      if (sql.startsWith('UPDATE user_addresses SET recipient_name')) return [{ affectedRows: 1 }, []];
      if (sql.startsWith('SELECT id, recipient_name')) {
        const district = params[0] === '10' ? null : 'Quận 1';
        return [[{
          id: params[0], recipient_name: 'Nguyễn An', phone: '+84901234567', address_line: '12 Nguyễn Huệ',
          ward: 'Bàn Cờ', district, province: 'Hồ Chí Minh', is_default: false,
          created_at: new Date(0), updated_at: new Date(0),
        }], []];
      }
      return [{ affectedRows: 1 }, []];
    },
  };
  const model = createUserModel({ async getConnection() { return connection; } });
  const currentAddress = { ...address(), isDefault: false };

  const created = await model.createAddress('5', currentAddress);
  const insert = statements.find(({ sql }) => sql.startsWith('INSERT INTO user_addresses'));
  assert.equal(insert.params[5], null);
  assert.equal(created.district, null);

  const updated = await model.updateAddress('5', '9', currentAddress);
  const update = statements.find(({ sql }) => sql.startsWith('UPDATE user_addresses SET recipient_name'));
  assert.match(update.sql, /district = COALESCE\(\?, district\)/);
  assert.equal(update.params[4], null);
  assert.equal(updated.district, 'Quận 1');
});
