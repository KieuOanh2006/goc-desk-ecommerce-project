const test = require('node:test');
const assert = require('node:assert/strict');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';
const { createProductModel } = require('../src/modules/products/product.model');
const { productImageUrlSchema } = require('../src/modules/products/product.schemas');
const productAdminRouter = require('../src/modules/products/product-admin.routes');

test('product image URLs allow safe assets and HTTPS only', () => {
  for (const value of ['images/lamp.jpg', '/images/lamp.jpg', 'https://cdn.example/lamp.jpg']) {
    assert.equal(productImageUrlSchema.safeParse(value).success, true, value);
  }

  for (const value of ['javascript:alert(1)', 'images/../private.txt', 'https://user:secret@cdn.example/lamp.jpg', 'http://cdn.example/lamp.jpg']) {
    assert.equal(productImageUrlSchema.safeParse(value).success, false, value);
  }
});

test('public product list filters and sorts by the active temporal sale price', async () => {
  let query;
  const database = {
    async execute(sql, params) {
      query = { sql, params };
      return [[{
        id: '18446744073709551615', name: 'Desk lamp', slug: 'desk-lamp', short_description: 'Warm light',
        category_slug: 'lamp', category_name: 'Lamps', brand_slug: 'maker', brand_name: 'Maker',
        price_from: '550000.00', image_url: null,
        variants_json: '[{"id":"18446744073709551614","colorName":"Black","imageUrl":"images/lamp-black.jpg","effectivePrice":550000,"stockQuantity":2}]',
        use_cases_json: '["work"]',
      }]];
    },
  };

  const products = await createProductModel(database).listProducts('', '', 'price_asc', '', '', null, '600000', '');

  assert.match(query.sql, /sale_starts_at <= CURRENT_TIMESTAMP/);
  assert.match(query.sql, /sale_ends_at >= CURRENT_TIMESTAMP/);
  assert.match(query.sql, /MIN\(priced\.effective_price\)/);
  assert.match(query.sql, /priced\.effective_price <= CAST/);
  assert.match(query.sql, /pv\.price_from ASC/);
  assert.match(query.sql, /JSON_ARRAYAGG\(JSON_OBJECT/);
  assert.match(query.sql, /'imageUrl', priced\.image_url/);
  assert.match(query.sql, /product_images image/);
  assert.equal(products[0].id, '18446744073709551615');
  assert.equal(query.params[4], '600000');
  assert.equal(products[0].priceFrom, '550000.00');
  assert.equal(products[0].categorySlug, 'lamp');
  assert.equal(products[0].brandName, 'Maker');
  assert.equal(products[0].variants[0].id, '18446744073709551614');
  assert.equal(products[0].variants[0].imageUrl, 'images/lamp-black.jpg');
  assert.deepEqual(products[0].uses, ['work']);
});

test('public product detail preserves base price and returns sale window and effective price', async () => {
  const database = {
    async execute() {
      return [[{
        product_id: '12', name: 'Desk lamp', slug: 'desk-lamp', short_description: null,
        description: null, specifications: null, brand_name: null, category_name: 'Lamps',
        variant_id: '21', sku: 'LAMP-BLK', color_name: 'Black', color_hex: '#000000',
        price: '680000.00', sale_price: '550000.00',
        sale_starts_at: '2026-11-24 00:00:00', sale_ends_at: null,
        effective_price: '550000.00', stock_quantity: 2, image_url: '/images/lamp.jpg',
      }]];
    },
  };

  const product = await createProductModel(database).getProductBySlug('desk-lamp');

  assert.equal(product.variants[0].price, '680000.00');
  assert.equal(product.variants[0].salePrice, '550000.00');
  assert.equal(product.variants[0].saleStartsAt, '2026-11-24 00:00:00');
  assert.equal(product.variants[0].saleEndsAt, null);
  assert.equal(product.variants[0].effectivePrice, '550000.00');
});

test('admin product detail returns hidden product and every variant with BIGINT string IDs', async () => {
  let query;
  const database = {
    async execute(sql, params) {
      query = { sql, params };
      return [[
        {
          id: '18446744073709551615', categoryId: '9', categorySlug: 'lighting', categoryName: 'Chiếu sáng',
          brandId: '4', brandSlug: 'desk-brand', brandName: 'Desk Brand',
          useCaseSlugs: '["work","study"]',
          imageUrl: 'images/hidden-lamp.png',
          name: 'Hidden lamp', slug: 'hidden-lamp',
          shortDescription: null, description: null, specifications: null, status: 'hidden',
          variantId: '18446744073709551614', sku: 'LAMP-HIDDEN', colorName: 'Black',
          colorHex: '#000000', variantStatus: 'inactive', price: '680000.00', stockQuantity: 0,
          salePrice: '620000.00', saleStartsAt: '2026-11-28T00:00', saleEndsAt: '2026-12-01T23:59',
          variantImageUrl: 'images/hidden-lamp-black.png',
        },
      ]];
    },
  };

  const product = await createProductModel(database).getAdminProductById('18446744073709551615');

  assert.match(query.sql, /LEFT JOIN product_variants/);
  assert.match(query.sql, /JOIN categories/);
  assert.match(query.sql, /LEFT JOIN brands/);
  assert.match(query.sql, /JSON_ARRAYAGG\(use_case\.slug\)/);
  assert.match(query.sql, /sale_price AS salePrice/);
  assert.match(query.sql, /product_images/);
  assert.doesNotMatch(query.sql, /p\.status\s*=\s*'active'|v\.status\s*=\s*'active'/);
  assert.deepEqual(query.params, ['18446744073709551615']);
  assert.equal(product.id, '18446744073709551615');
  assert.equal(product.status, 'hidden');
  assert.equal(product.categorySlug, 'lighting');
  assert.equal(product.brandSlug, 'desk-brand');
  assert.deepEqual(product.useCaseSlugs, ['work', 'study']);
  assert.equal(product.imageUrl, 'images/hidden-lamp.png');
  assert.equal(product.variants[0].id, '18446744073709551614');
  assert.equal(product.variants[0].imageUrl, 'images/hidden-lamp-black.png');
  assert.equal(product.variants[0].status, 'inactive');
  assert.equal(product.variants[0].stockQuantity, 0);
  assert.equal(product.variants[0].salePrice, '620000.00');
  assert.equal(product.variants[0].saleStartsAt, '2026-11-28T00:00');
});

test('admin product input rejects invalid sale prices and malformed local sale times', () => {
  const { createProductSchema, updateVariantSchema } = productAdminRouter.productAdminSchemas;
  const valid = {
    name: 'Đèn bàn', slug: 'den-ban', categorySlug: 'den-ban',
    brandSlug: null, useCaseSlugs: ['work'], specifications: [['Công suất', '8 W']],
    variants: [{ sku: 'LAMP-01', colorName: 'Gỗ', price: 100000, salePrice: 80000, stockQuantity: 2,
      saleStartsAt: '2026-11-29T09:00', saleEndsAt: '2026-11-30T09:00', imageUrl: 'images/lamp.jpg' }],
  };
  assert.equal(createProductSchema.safeParse(valid).success, true);
  assert.equal(createProductSchema.safeParse({ ...valid, variants: [{ ...valid.variants[0], salePrice: 100000 }] }).success, false);
  assert.equal(createProductSchema.safeParse({ ...valid, variants: [{ ...valid.variants[0], saleStartsAt: '2026-02-31T09:00' }] }).success, false);
  assert.equal(createProductSchema.safeParse({ ...valid, variants: [{ ...valid.variants[0], saleEndsAt: '2026-11-28T09:00' }] }).success, false);
  assert.equal(updateVariantSchema.safeParse({ stockQuantity: 5, stockChangeReason: 'Kiểm kê kho' }).success, true);
  assert.equal(updateVariantSchema.safeParse({ stockQuantity: 5, stockChangeReason: 'ok' }).success, false);
  assert.equal(updateVariantSchema.safeParse({ stockChangeReason: 'Kiểm kê kho' }).success, false);
});
