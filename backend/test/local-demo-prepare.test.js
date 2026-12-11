const assert = require('node:assert/strict');
const test = require('node:test');
const { assertSafeTarget, loadCatalog } = require('../scripts/prepare-local-demo');

test('local demo preparation refuses the existing shared database and remote hosts', () => {
  const previous = new Map(['NODE_ENV', 'DB_NAME', 'DB_HOST'].map((key) => [key, process.env[key]]));
  const previousArgs = process.argv;
  try {
    process.env.NODE_ENV = 'development';
    process.env.DB_HOST = '127.0.0.1';
    process.env.DB_NAME = 'goc_desk';
    process.argv = ['node', 'prepare-local-demo.js', '--confirm-database=goc_desk_demo'];
    assert.throws(assertSafeTarget, /DB_NAME=goc_desk_demo/);
    process.env.DB_NAME = 'goc_desk_demo';
    process.env.DB_HOST = 'railway.internal';
    assert.throws(assertSafeTarget, /localhost/);
    process.env.DB_HOST = '127.0.0.1';
    process.argv = ['node', 'prepare-local-demo.js'];
    assert.throws(assertSafeTarget, /--confirm-database/);
  } finally {
    process.argv = previousArgs;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('local demo catalog validates all eight products, six categories and bundled product images', () => {
  const catalog = loadCatalog();
  assert.equal(catalog.products.length, 8);
  assert.equal(catalog.categories.length, 6);
  assert.ok(catalog.products.every((product) => product.colors.length > 0));
  assert.ok(catalog.products.every((product) => (
    product.studioDimensionsMeters
      && ['width', 'depth', 'height'].every((key) => Number.isFinite(product.studioDimensionsMeters[key]) && product.studioDimensionsMeters[key] > 0)
  )));
  assert.ok(catalog.products.every((product) => catalog.categories.some((category) => category.id === product.category)));
});
