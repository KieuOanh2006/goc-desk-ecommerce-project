const pool = require('../../config/database');

function createProductModel(database = pool) {
            async function listProducts(
    search = '', category = '', sort = '', brand = '', color = '',
    minPrice = null, maxPrice = null, useCase = ''
  ) {
    const sortOptions = new Map([
      ['price_asc', 'pv.price_from IS NULL, pv.price_from ASC, p.id ASC'],
      ['price_desc', 'pv.price_from IS NULL, pv.price_from DESC, p.id ASC'],
      ['name_asc', 'p.name ASC, p.id ASC'],
    ]);

    const orderBy = sortOptions.get(sort) || 'p.id DESC';
    const hasVariantFilter = color !== '' || minPrice !== null || maxPrice !== null;

    const [rows] = await database.execute(
      `SELECT p.id, p.name, p.slug, p.short_description,
              c.slug AS category_slug, c.name AS category_name,
              b.slug AS brand_slug, b.name AS brand_name,
              pv.price_from, pv.variants_json, use_case.use_cases_json,
              (SELECT i.image_url
               FROM product_images AS i
               WHERE i.product_id = p.id AND i.variant_id IS NULL
               ORDER BY i.is_primary DESC, i.sort_order, i.id
               LIMIT 1) AS image_url
       FROM products AS p
       JOIN categories AS c ON c.id = p.category_id
       LEFT JOIN brands AS b ON b.id = p.brand_id
       JOIN (
           SELECT priced.product_id,
                  MIN(priced.effective_price) AS price_from,
                  JSON_ARRAYAGG(JSON_OBJECT(
                    'id', CAST(priced.variant_id AS CHAR),
                    'sku', priced.sku,
                    'colorName', priced.color_name,
                    'colorHex', priced.color_hex,
                    'imageUrl', priced.image_url,
                    'price', priced.price,
                    'salePrice', priced.sale_price,
                    'effectivePrice', priced.effective_price,
                    'stockQuantity', priced.stock_quantity
                  )) AS variants_json
         FROM (
           SELECT v.id AS variant_id, v.product_id, v.sku, v.color_name, v.color_hex,
                  v.price, v.sale_price, v.stock_quantity,
                  COALESCE(
                    (SELECT image.image_url FROM product_images image
                     WHERE image.product_id = v.product_id AND image.variant_id = v.id
                     ORDER BY image.is_primary DESC, image.sort_order, image.id LIMIT 1),
                    (SELECT image.image_url FROM product_images image
                     WHERE image.product_id = v.product_id AND image.variant_id IS NULL
                     ORDER BY image.is_primary DESC, image.sort_order, image.id LIMIT 1)
                  ) AS image_url,
                  CASE WHEN v.sale_price IS NOT NULL
                         AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= CURRENT_TIMESTAMP)
                         AND (v.sale_ends_at IS NULL OR v.sale_ends_at >= CURRENT_TIMESTAMP)
                       THEN v.sale_price ELSE v.price END AS effective_price
           FROM product_variants AS v
           WHERE v.status = 'active'
         ) AS priced
         WHERE (? = '' OR priced.color_name = ?)
           AND (? IS NULL OR priced.effective_price >= CAST(? AS DECIMAL(12,2)))
           AND (? IS NULL OR priced.effective_price <= CAST(? AS DECIMAL(12,2)))
         GROUP BY priced.product_id
       ) AS pv ON pv.product_id = p.id
       LEFT JOIN (
         SELECT pu.product_id, JSON_ARRAYAGG(u.slug) AS use_cases_json
         FROM product_use_cases AS pu
         JOIN use_cases AS u ON u.id = pu.use_case_id
         GROUP BY pu.product_id
       ) AS use_case ON use_case.product_id = p.id
       WHERE p.status = 'active'
         AND LOCATE(?, p.name) > 0
       AND (? = '' OR c.slug = ?)
       AND (? = '' OR b.slug = ?)
         AND (? = 0 OR pv.product_id IS NOT NULL)
                  AND (? = '' OR EXISTS (
           SELECT 1
           FROM product_use_cases AS pu
           JOIN use_cases AS u ON u.id = pu.use_case_id
           WHERE pu.product_id = p.id AND u.slug = ?
         ))
       ORDER BY ${orderBy}`,
      [
        color, color, minPrice, minPrice, maxPrice, maxPrice,
        search, category, category, brand, brand,
        hasVariantFilter ? 1 : 0,
                useCase, useCase,
      ]
    );

    return rows.map((row) => {
      let variants = row.variants_json || [];
      if (typeof variants === 'string') {
        try { variants = JSON.parse(variants); } catch { variants = []; }
      }
      let uses = row.use_cases_json || [];
      if (typeof uses === 'string') {
        try { uses = JSON.parse(uses); } catch { uses = []; }
      }
      return {
        id: String(row.id),
        name: row.name,
        slug: row.slug,
        shortDescription: row.short_description,
        categorySlug: row.category_slug,
        categoryName: row.category_name,
        brandSlug: row.brand_slug,
        brandName: row.brand_name,
        priceFrom: row.price_from,
        imageUrl: row.image_url,
        variants: Array.isArray(variants) ? variants : [],
        uses: Array.isArray(uses) ? uses : [],
      };
    });
  }

  async function getProductBySlug(slug) {
    const [rows] = await database.execute(
      `SELECT p.id AS product_id, p.name, p.slug,
                    p.short_description, p.description, p.specifications,
              b.name AS brand_name, c.name AS category_name,
              v.id AS variant_id, v.sku, v.color_name, v.color_hex,
              v.price, v.sale_price, v.sale_starts_at, v.sale_ends_at,
              CASE WHEN v.sale_price IS NOT NULL
                     AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= CURRENT_TIMESTAMP)
                     AND (v.sale_ends_at IS NULL OR v.sale_ends_at >= CURRENT_TIMESTAMP)
                   THEN v.sale_price ELSE v.price END AS effective_price,
              v.stock_quantity,
              COALESCE(
                (SELECT i.image_url
                 FROM product_images AS i
                 WHERE i.product_id = p.id AND i.variant_id = v.id
                 ORDER BY i.is_primary DESC, i.sort_order, i.id
                 LIMIT 1),
                (SELECT i.image_url
                 FROM product_images AS i
                 WHERE i.product_id = p.id AND i.variant_id IS NULL
                 ORDER BY i.is_primary DESC, i.sort_order, i.id
                 LIMIT 1)
              ) AS image_url
       FROM products AS p
              JOIN categories AS c ON c.id = p.category_id
       LEFT JOIN brands AS b ON b.id = p.brand_id
       LEFT JOIN product_variants AS v
         ON v.product_id = p.id AND v.status = 'active'
       WHERE p.slug = ? AND p.status = 'active'
       ORDER BY v.id`,
      [slug]
    );

    if (rows.length === 0) return null;

    const product = rows[0];
    const [imageRows] = await database.execute(
      `SELECT CAST(variant_id AS CHAR) AS variantId, image_url AS imageUrl, alt_text AS altText,
         sort_order AS sortOrder, is_primary AS isPrimary
       FROM product_images WHERE product_id = ? ORDER BY variant_id IS NOT NULL, variant_id, is_primary DESC, sort_order, id`,
      [product.product_id],
    );
    const productImages = imageRows.filter((image) => image.variantId == null).map((image) => ({
      imageUrl: image.imageUrl, altText: image.altText, sortOrder: Number(image.sortOrder), isPrimary: Boolean(image.isPrimary),
    }));
    const variantImages = new Map();
    for (const image of imageRows) {
      if (image.variantId == null) continue;
      if (!variantImages.has(image.variantId)) variantImages.set(image.variantId, []);
      variantImages.get(image.variantId).push({
        imageUrl: image.imageUrl, altText: image.altText, sortOrder: Number(image.sortOrder), isPrimary: Boolean(image.isPrimary),
      });
    }
    return {
      id: String(product.product_id),
      name: product.name,
      slug: product.slug,
            shortDescription: product.short_description,
      description: product.description,
      brandName: product.brand_name,
      categoryName: product.category_name,
      specifications: product.specifications,
      images: productImages,
      variants: rows
        .filter((row) => row.variant_id !== null)
        .map((row) => ({
          id: String(row.variant_id),
          sku: row.sku,
          colorName: row.color_name,
          colorHex: row.color_hex,
          imageUrl: row.image_url,
          images: variantImages.get(String(row.variant_id)) || [],
          price: row.price,
          salePrice: row.sale_price,
          saleStartsAt: row.sale_starts_at,
          saleEndsAt: row.sale_ends_at,
          effectivePrice: row.effective_price,
          stockQuantity: row.stock_quantity,
        })),
    };
  }

  async function getAdminProductById(productId) {
    const [rows] = await database.execute(
      `SELECT CAST(p.id AS CHAR) AS id, CAST(p.category_id AS CHAR) AS categoryId,
              c.slug AS categorySlug, c.name AS categoryName,
              CAST(p.brand_id AS CHAR) AS brandId, b.slug AS brandSlug, b.name AS brandName,
              p.name, p.slug, p.short_description AS shortDescription,
              p.description, p.specifications, p.warranty_months AS warrantyMonths, p.status,
              CAST(v.id AS CHAR) AS variantId, v.sku,
              v.color_name AS colorName, v.color_hex AS colorHex,
              v.status AS variantStatus, v.price, v.stock_quantity AS stockQuantity,
              v.sale_price AS salePrice,
              DATE_FORMAT(v.sale_starts_at, '%Y-%m-%dT%H:%i') AS saleStartsAt,
              DATE_FORMAT(v.sale_ends_at, '%Y-%m-%dT%H:%i') AS saleEndsAt,
              (SELECT image.image_url FROM product_images AS image
               WHERE image.product_id = p.id AND image.variant_id IS NULL AND image.is_primary = 1
               ORDER BY image.sort_order, image.id LIMIT 1) AS imageUrl,
              (SELECT image.image_url FROM product_images AS image
               WHERE image.product_id = p.id AND image.variant_id = v.id AND image.is_primary = 1
               ORDER BY image.sort_order, image.id LIMIT 1) AS variantImageUrl,
              (SELECT JSON_ARRAYAGG(use_case.slug)
                 FROM product_use_cases product_use_case
                 JOIN use_cases use_case ON use_case.id = product_use_case.use_case_id
                 WHERE product_use_case.product_id = p.id) AS useCaseSlugs
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN product_variants v ON v.product_id = p.id
       WHERE p.id = ?
       ORDER BY v.id`,
      [productId],
    );

    if (rows.length === 0) return null;

    let useCaseSlugs = rows[0].useCaseSlugs || [];
    if (typeof useCaseSlugs === 'string') {
      try { useCaseSlugs = JSON.parse(useCaseSlugs); } catch { useCaseSlugs = []; }
    }
    const product = {
      id: rows[0].id,
      categoryId: rows[0].categoryId,
      categorySlug: rows[0].categorySlug,
      categoryName: rows[0].categoryName,
      brandId: rows[0].brandId,
      brandSlug: rows[0].brandSlug,
      brandName: rows[0].brandName,
      name: rows[0].name,
      slug: rows[0].slug,
      shortDescription: rows[0].shortDescription,
      description: rows[0].description,
      specifications: rows[0].specifications,
      warrantyMonths: Number(rows[0].warrantyMonths || 12),
      useCaseSlugs: Array.isArray(useCaseSlugs) ? useCaseSlugs : [],
      status: rows[0].status,
      imageUrl: rows[0].imageUrl,
      variants: rows.filter((row) => row.variantId !== null).map((row) => ({
        id: row.variantId,
        sku: row.sku,
        colorName: row.colorName,
        colorHex: row.colorHex,
        imageUrl: row.variantImageUrl,
        status: row.variantStatus,
        price: row.price,
        stockQuantity: row.stockQuantity,
        salePrice: row.salePrice,
        saleStartsAt: row.saleStartsAt,
        saleEndsAt: row.saleEndsAt,
      })),
    };

    return product;
  }

  return { listProducts, getProductBySlug, getAdminProductById };
}

module.exports = { createProductModel };
