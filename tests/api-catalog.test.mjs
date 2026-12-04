import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/api-catalog.js', import.meta.url), 'utf8');
const requests = [];

function mountCatalog({ fail = false, productImageUrl = '/images/lamp.jpg', variantImageUrl } = {}) {
  const catalog = {
    categories: [],
    products: [{ id: 'desk-lamp', colors: [{ id: 'white', name: 'Trắng' }] }],
  };
  const window = {
    GocDeskCatalog: catalog,
    GocDeskApi: {
      async request(path) {
        requests.push(path);
        if (fail) throw new Error('service unavailable');
        return { ok: true, path };
      },
      async json(response) {
        const values = {
          products: [{
            id: '12', slug: 'desk-lamp', name: 'Desk &amp; lamp', shortDescription: 'Warm &quot;light&quot;',
            categorySlug: 'lamp', categoryName: 'Đèn bàn', brandSlug: 'maker', brandName: 'Maker',
            priceFrom: '550000.00', imageUrl: productImageUrl, uses: ['work'],
            variants: [{ id: '21', sku: 'LAMP-WHITE', colorName: 'Trắng', colorHex: '#ffffff', effectivePrice: '550000.00', stockQuantity: 2, imageUrl: variantImageUrl }],
          }],
          categories: [{ id: '2', slug: 'lamp', name: 'Đèn bàn' }],
          brands: [{ id: '3', slug: 'maker', name: 'Maker' }],
          'use-cases': [{ id: '4', slug: 'work', name: 'Làm việc' }],
        };
        return { success: true, data: values[response.path.replace('/api/', '').split('?')[0]] };
      },
    },
  };
  vm.runInNewContext(source, { globalThis: window, URL });
  return catalog;
}

test('API catalog maps database products, variant IDs, prices, stock, and filters', async () => {
  const catalog = mountCatalog();
  await catalog.ready;

  assert.equal(catalog.apiAvailable, true);
  assert.equal(catalog.products[0].id, 'desk-lamp');
  assert.equal(catalog.products[0].name, 'Desk & lamp');
  assert.equal(catalog.products[0].description, 'Warm "light"');
  assert.equal(catalog.products[0].backendId, '12');
  assert.equal(catalog.products[0].price, 550000);
  assert.equal(catalog.products[0].category, 'lamp');
  assert.equal(catalog.products[0].brandSlug, 'maker');
  assert.equal(catalog.products[0].uses[0], 'work');
  assert.equal(catalog.products[0].colors[0].id, '21');
  assert.equal(catalog.products[0].colors[0].legacyIds[0], 'white');
  assert.equal(catalog.products[0].colors[0].image, 'images/lamp.jpg');
  assert.equal(catalog.categories[0].id, 'lamp');
  assert.equal(catalog.useCases[0].name, 'Làm việc');
  assert.equal(catalog.decodeText('&#x1F4A1; &unknown;'), '💡 &unknown;');
  assert.deepEqual(requests, ['products', 'categories?limit=100', 'brands?limit=100', 'use-cases?limit=100']);
});

test('API catalog accepts product image paths supported by Backend validation', async () => {
  const imagePath = '/images/bàn làm việc/đèn café.png';
  const catalog = mountCatalog({ productImageUrl: imagePath, variantImageUrl: imagePath });
  await catalog.ready;

  assert.equal(catalog.products[0].image, imagePath.slice(1));
  assert.equal(catalog.products[0].colors[0].image, imagePath.slice(1));
  assert.equal(catalog.safeImageUrl('https://cdn.example/ảnh gốc.png'), 'https://cdn.example/ảnh gốc.png');
  assert.equal(catalog.safeImageUrl('images/../private.png'), 'images/setup-3d-fallback.svg');
  assert.equal(catalog.safeImageUrl('http://cdn.example/image.png'), 'images/setup-3d-fallback.svg');
  assert.equal(catalog.safeImageUrl('https://user:secret@cdn.example/image.png'), 'images/setup-3d-fallback.svg');
});

test('API catalog clears static examples and exposes an error when the API is unavailable', async () => {
  const catalog = mountCatalog({ fail: true });
  await catalog.ready;

  assert.equal(catalog.apiAvailable, false);
  assert.equal(catalog.products.length, 0);
  assert.equal(catalog.categories.length, 0);
  assert.equal(catalog.apiError, 'service unavailable');
});
