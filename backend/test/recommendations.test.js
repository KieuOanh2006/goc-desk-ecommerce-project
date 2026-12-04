const test = require('node:test');
const assert = require('node:assert/strict');
const { createRecommendationsModel } = require('../src/modules/recommendations/recommendations.model');

function candidate({ id, slug, categoryId, useCaseIds = [], updatedAt = '2026-12-03T00:00:00Z' }) {
  return {
    id: String(id), slug, name: slug, shortDescription: 'QA item',
    categoryId: String(categoryId), categorySlug: 'desk', categoryName: 'Desk',
    imageUrl: '/uploads/00000000-0000-0000-0000-000000000001.webp',
    effectivePrice: '100', useCaseIds: JSON.stringify(useCaseIds), useCaseSlugs: '[]', updatedAt,
  };
}

test('product recommendations exclude the viewed product and rank same category/use case first', async () => {
  const queries = [];
  const database = {
    async execute(sql, values) {
      queries.push({ sql, values });
      if (sql.includes('AVG(v.price)')) return [[{ id: '1', categoryId: '10', averagePrice: '100' }], []];
      if (sql.includes('FROM product_use_cases WHERE product_id')) return [[{ useCaseId: '20' }], []];
      return [[
        candidate({ id: 1, slug: 'anchor', categoryId: 10, useCaseIds: [20] }),
        candidate({ id: 2, slug: 'same-category', categoryId: 10 }),
        candidate({ id: 3, slug: 'same-use-case', categoryId: 11, useCaseIds: [20] }),
        candidate({ id: 4, slug: 'unrelated', categoryId: 12 }),
      ], []];
    },
  };
  const products = await createRecommendationsModel(database).list({ productSlug: 'anchor', limit: 3 });
  assert.deepEqual(products.map((product) => product.slug), ['same-category', 'same-use-case', 'unrelated']);
  assert.equal(products[0].reason, 'Cùng danh mục bạn quan tâm');
  assert.equal(queries.length, 3);
});

test('member recommendations use their recent view history and exclude viewed products', async () => {
  const database = {
    async execute(sql) {
      if (sql.includes('FROM product_views pv')) return [[
        { productId: '5', categoryId: '10', useCaseId: '20', viewCount: 2 },
      ], []];
      return [[
        candidate({ id: 5, slug: 'already-viewed', categoryId: 10, useCaseIds: [20] }),
        candidate({ id: 6, slug: 'match', categoryId: 10, useCaseIds: [20] }),
        candidate({ id: 7, slug: 'fallback', categoryId: 11 }),
      ], []];
    },
  };
  const products = await createRecommendationsModel(database).list({ userId: '4', limit: 5 });
  assert.deepEqual(products.map((product) => product.slug), ['match', 'fallback']);
  assert.equal(products[0].reason, 'Cùng danh mục bạn quan tâm');
});
