const test = require('node:test');
const assert = require('node:assert/strict');
const { createProductInventoryModel } = require('../src/modules/products/product-inventory.model');

function fakeConnection({ stockQuantity = '4' } = {}) {
  const calls = [];
  const connection = {
    calls,
    async beginTransaction() { calls.push({ method: 'beginTransaction' }); },
    async execute(sql, params = []) {
      calls.push({ method: 'execute', sql, params });
      if (sql.startsWith('SELECT sku, color_name')) return [[{ sku: 'SKU-1', colorName: 'Kem', colorHex: '#ffffff', price: '100.00', salePrice: null, saleStartsAt: null, saleEndsAt: null, stockQuantity }]];
      return [{ affectedRows: 1 }];
    },
    async commit() { calls.push({ method: 'commit' }); },
    async rollback() { calls.push({ method: 'rollback' }); },
    release() { calls.push({ method: 'release' }); },
  };
  return connection;
}

test('inventory updates stock and writes its reason in one locked transaction', async () => {
  const connection = fakeConnection();
  const model = createProductInventoryModel({ getConnection: async () => connection });
  const result = await model.updateVariant('12', '34', { stockQuantity: 7 }, '56', 'Kiểm kê kho');

  assert.deepEqual(result, { updated: true, stockChanged: true });
  assert.match(connection.calls[1].sql, /FOR UPDATE/);
  assert.match(connection.calls[2].sql, /UPDATE product_variants SET stock_quantity = \?/);
  assert.match(connection.calls[3].sql, /INSERT INTO product_stock_movements/);
  assert.deepEqual(connection.calls[3].params, ['12', '34', '56', 4, 7, 'Kiểm kê kho']);
  assert.equal(connection.calls.at(-2).method, 'commit');
  assert.equal(connection.calls.at(-1).method, 'release');
});

test('a changed quantity requires a reason and rolls back without writing stock history', async () => {
  const connection = fakeConnection();
  const model = createProductInventoryModel({ getConnection: async () => connection });
  const result = await model.updateVariant('12', '34', { stockQuantity: 7 }, '56', '');

  assert.deepEqual(result, { reasonRequired: true });
  assert.equal(connection.calls.filter((call) => call.sql?.includes('INSERT INTO product_stock_movements')).length, 0);
  assert.equal(connection.calls.at(-2).method, 'rollback');
  assert.equal(connection.calls.at(-1).method, 'release');
});

test('unchanged stock does not add a movement record', async () => {
  const connection = fakeConnection({ stockQuantity: '4' });
  const model = createProductInventoryModel({ getConnection: async () => connection });
  const result = await model.updateVariant('12', '34', { stockQuantity: 4 }, '56', '');

  assert.deepEqual(result, { updated: true, stockChanged: false });
  assert.equal(connection.calls.filter((call) => call.sql?.includes('INSERT INTO product_stock_movements')).length, 0);
  assert.equal(connection.calls.at(-2).method, 'commit');
});

test('stock history limits results and keeps BIGINT identifiers as strings', async () => {
  let call;
  const model = createProductInventoryModel({
    async execute(sql, params) {
      call = { sql, params };
      return [[{ id: '18446744073709551615', productId: '12', variantId: '34', previousQuantity: 4, newQuantity: 7 }]];
    },
  });
  const rows = await model.listMovements(500);

  assert.match(call.sql, /CAST\(m\.id AS CHAR\) AS id/);
  assert.deepEqual(call.params, [250]);
  assert.equal(rows[0].id, '18446744073709551615');
  assert.equal(rows[0].newQuantity, 7);
});
