const pool = require('../../config/database');

function parseJson(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function createRecommendationsModel(database = pool) {
  async function list({ userId = null, productSlug = '', limit = 8 } = {}) {
    const categories = new Map();
    const useCases = new Map();
    const excluded = new Set();
    let anchorPrice = 0;
    if (productSlug) {
      const [anchors] = await database.execute(
        `SELECT p.id, p.category_id AS categoryId, AVG(v.price) AS averagePrice
         FROM products p JOIN product_variants v ON v.product_id = p.id AND v.status = 'active'
         WHERE p.slug = ? AND p.status = 'active' GROUP BY p.id LIMIT 1`, [productSlug],
      );
      if (anchors[0]) {
        categories.set(String(anchors[0].categoryId), 3);
        excluded.add(String(anchors[0].id));
        anchorPrice = Number(anchors[0].averagePrice) || 0;
        const [anchorUses] = await database.execute(
          `SELECT use_case_id AS useCaseId FROM product_use_cases WHERE product_id = ?`, [anchors[0].id],
        );
        for (const row of anchorUses) useCases.set(String(row.useCaseId), 3);
      }
    } else if (userId) {
      const [history] = await database.execute(
        `SELECT p.id AS productId, p.category_id AS categoryId, pu.use_case_id AS useCaseId,
           COUNT(*) AS viewCount
         FROM product_views pv JOIN products p ON p.id = pv.product_id
         LEFT JOIN product_use_cases pu ON pu.product_id = p.id
         WHERE pv.user_id = ? AND pv.viewed_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 30 DAY)
           AND p.status = 'active'
         GROUP BY p.id, p.category_id, pu.use_case_id
         ORDER BY MAX(pv.viewed_at) DESC LIMIT 120`, [userId],
      );
      for (const row of history) {
        excluded.add(String(row.productId));
        const weight = Math.min(Number(row.viewCount) || 1, 5);
        const categoryKey = String(row.categoryId);
        categories.set(categoryKey, Math.min((categories.get(categoryKey) || 0) + weight, 20));
        if (row.useCaseId != null) {
          const useCaseKey = String(row.useCaseId);
          useCases.set(useCaseKey, Math.min((useCases.get(useCaseKey) || 0) + weight, 20));
        }
      }
    }

    const [rows] = await database.execute(
      `SELECT CAST(p.id AS CHAR) AS id, p.slug, p.name, p.short_description AS shortDescription,
         c.id AS categoryId, c.slug AS categorySlug, c.name AS categoryName,
         (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND i.variant_id IS NULL
          ORDER BY i.is_primary DESC, i.sort_order, i.id LIMIT 1) AS imageUrl,
         (SELECT MIN(CASE WHEN v.sale_price IS NOT NULL
           AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= CURRENT_TIMESTAMP)
           AND (v.sale_ends_at IS NULL OR v.sale_ends_at >= CURRENT_TIMESTAMP)
           THEN v.sale_price ELSE v.price END)
          FROM product_variants v WHERE v.product_id = p.id AND v.status = 'active' AND v.stock_quantity > 0) AS effectivePrice,
         (SELECT JSON_ARRAYAGG(pu.use_case_id) FROM product_use_cases pu WHERE pu.product_id = p.id) AS useCaseIds,
         (SELECT JSON_ARRAYAGG(u.slug) FROM product_use_cases pu JOIN use_cases u ON u.id = pu.use_case_id WHERE pu.product_id = p.id) AS useCaseSlugs,
         p.updated_at AS updatedAt
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.status = 'active'
         AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.status = 'active' AND v.stock_quantity > 0)
       ORDER BY p.updated_at DESC, p.id DESC LIMIT 150`,
      [],
    );
    const products = rows.filter((row) => !excluded.has(String(row.id))).map((row) => {
      const ids = parseJson(row.useCaseIds).map(String);
      const categoryScore = categories.get(String(row.categoryId)) || 0;
      const useCaseScore = ids.reduce((sum, id) => sum + (useCases.get(id) || 0), 0);
      const candidatePrice = Number(row.effectivePrice) || 0;
      const priceScore = anchorPrice && candidatePrice
        ? Math.max(0, 4 - Math.abs(Math.log(candidatePrice / anchorPrice)))
        : 0;
      const freshness = Math.max(0, 2 - ((Date.now() - new Date(row.updatedAt).getTime()) / 86_400_000 / 30));
      let reason = 'Đang được giới thiệu';
      if (categoryScore > 0) reason = 'Cùng danh mục bạn quan tâm';
      else if (useCaseScore > 0) reason = 'Phù hợp nhu cầu bạn đã xem';
      return {
        id: String(row.id), slug: row.slug, name: row.name, shortDescription: row.shortDescription,
        categoryId: String(row.categoryId), categorySlug: row.categorySlug, categoryName: row.categoryName,
        imageUrl: row.imageUrl, effectivePrice: row.effectivePrice == null ? null : String(row.effectivePrice),
        useCases: parseJson(row.useCaseSlugs), reason,
        _score: categoryScore * 12 + useCaseScore * 8 + priceScore + freshness,
        _updatedAt: new Date(row.updatedAt).getTime() || 0,
      };
    });
    products.sort((a, b) => b._score - a._score || b._updatedAt - a._updatedAt || a.name.localeCompare(b.name, 'vi'));
    return products.slice(0, Math.min(Math.max(Number(limit) || 8, 1), 20)).map(({ _score, _updatedAt, ...product }) => product);
  }

  return { list };
}

module.exports = { createRecommendationsModel };
