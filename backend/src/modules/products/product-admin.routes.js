const express = require('express');
const { z } = require('zod');
const pool = require('../../config/database');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createProductController } = require('./product.controller');
const { createProductInventoryModel } = require('./product-inventory.model');
const { adminProductParamsSchema, productImageUrlSchema } = require('./product.schemas');
const { uploadProductImage, saveProductImage, removeStoredProductImage, getProductImageDirectory } = require('./product-image-storage');

const router = express.Router();
const productController = createProductController();
const productInventoryModel = createProductInventoryModel(pool);

const slugSchema = z.string().trim().min(1).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
function isValidLocalDateTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 16) === value;
}
const productDateTimeSchema = z.string().refine(isValidLocalDateTime, 'Thời gian ưu đãi không hợp lệ.');
const productSpecificationsSchema = z.array(z.tuple([
  z.string().trim().min(1).max(120), z.string().trim().min(1).max(500),
])).max(100);

function validateSaleWindow(value, context, price = value.price) {
  if (value.salePrice !== undefined && value.salePrice !== null && Number(value.salePrice) >= Number(price)) {
    context.addIssue({ code: 'custom', path: ['salePrice'], message: 'Giá ưu đãi phải thấp hơn giá bán gốc.' });
  }
  if ((value.saleStartsAt || value.saleEndsAt) && value.salePrice == null) {
    context.addIssue({ code: 'custom', path: ['salePrice'], message: 'Cần nhập giá ưu đãi trước khi đặt thời gian áp dụng.' });
  }
  if (value.saleStartsAt && value.saleEndsAt && Date.parse(value.saleStartsAt) >= Date.parse(value.saleEndsAt)) {
    context.addIssue({ code: 'custom', path: ['saleEndsAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.' });
  }
}

async function recordInitialStock(connection, productId, variantId, stockQuantity, actorUserId) {
  if (!stockQuantity) return;
  await connection.execute(
    `INSERT INTO product_stock_movements
       (product_id, variant_id, changed_by_user_id, previous_quantity, new_quantity, reason)
     VALUES (?, ?, ?, 0, ?, 'Tồn kho ban đầu khi tạo biến thể')`,
    [productId, variantId, actorUserId, stockQuantity],
  );
}

const variantSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  colorName: z.string().trim().min(1).max(60),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  price: z.number().int().min(0).max(9999999999),
  salePrice: z.number().int().min(0).max(9999999999).nullable().optional(),
  saleStartsAt: productDateTimeSchema.nullable().optional(),
  saleEndsAt: productDateTimeSchema.nullable().optional(),
  stockQuantity: z.number().int().min(0).max(4294967295),
  imageUrl: productImageUrlSchema.optional(),
}).strict().superRefine((value, context) => validateSaleWindow(value, context));

const createProductSchema = z.object({
  name: z.string().trim().min(1).max(180),
  slug: slugSchema.max(200),
  categorySlug: slugSchema.max(120),
  shortDescription: z.string().trim().max(500).optional(),
  description: z.string().trim().max(16000).optional(),
  warrantyMonths: z.number().int().min(1).max(120).default(12),
  brandSlug: slugSchema.max(120).nullable().optional(),
  useCaseSlugs: z.array(slugSchema.max(120)).max(50).optional(),
  specifications: productSpecificationsSchema.optional(),
  imageUrl: productImageUrlSchema.optional(),
  variants: z.array(variantSchema).min(1),
}).strict();

router.post(
  '/',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({ body: createProductSchema }),
  async (req, res, next) => {
    let connection;
    let transactionStarted = false;

    try {
      const { name, slug, categorySlug, shortDescription, description, brandSlug, useCaseSlugs, specifications, imageUrl, warrantyMonths, variants } = req.validated.body;
      connection = await pool.getConnection();
      await connection.beginTransaction();
      transactionStarted = true;

      const [categories] = await connection.execute(
        'SELECT id FROM categories WHERE slug = ?',
        [categorySlug.trim()]
      );

      if (categories.length === 0) {
        throw createApiError(400, 'CATEGORY_NOT_FOUND', 'Danh mục không tồn tại.');
      }

      let brandId = null;
      if (brandSlug) {
        const [brands] = await connection.execute(
          'SELECT id FROM brands WHERE slug = ? LIMIT 1', [brandSlug],
        );
        if (!brands[0]) throw createApiError(422, 'BRAND_NOT_FOUND', 'Thương hiệu đã chọn chưa tồn tại.');
        brandId = brands[0].id;
      }
      const distinctUseCaseSlugs = [...new Set(useCaseSlugs || [])];
      let useCases = [];
      if (distinctUseCaseSlugs.length) {
        const placeholders = distinctUseCaseSlugs.map(() => '?').join(', ');
        [useCases] = await connection.execute(
          `SELECT id FROM use_cases WHERE slug IN (${placeholders})`, distinctUseCaseSlugs,
        );
        if (useCases.length !== distinctUseCaseSlugs.length) {
          throw createApiError(422, 'USE_CASE_NOT_FOUND', 'Có nhu cầu sử dụng chưa tồn tại.');
        }
      }

      const [product] = await connection.execute(
        `INSERT INTO products (category_id, brand_id, name, slug, short_description, description, specifications, warranty_months, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        [categories[0].id, brandId, name.trim(), slug.trim(), shortDescription?.trim() ?? null,
          description?.trim() ?? null, specifications ? JSON.stringify(specifications) : null, warrantyMonths]
      );

      for (const useCase of useCases) {
        await connection.execute('INSERT INTO product_use_cases (product_id, use_case_id) VALUES (?, ?)', [product.insertId, useCase.id]);
      }

      for (const variant of variants) {
        const [insertedVariant] = await connection.execute(
          `INSERT INTO product_variants
             (product_id, sku, color_name, color_hex, price, sale_price, sale_starts_at, sale_ends_at, stock_quantity)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            product.insertId,
            variant.sku.trim(),
            variant.colorName.trim(),
            variant.colorHex ?? null,
            variant.price,
            variant.salePrice ?? null,
            variant.saleStartsAt ? `${variant.saleStartsAt.replace('T', ' ')}:00` : null,
            variant.saleEndsAt ? `${variant.saleEndsAt.replace('T', ' ')}:00` : null,
            variant.stockQuantity,
          ]
        );
        await recordInitialStock(connection, product.insertId, insertedVariant.insertId, variant.stockQuantity, req.auth.user.id);
        if (variant.imageUrl) {
          await connection.execute(
            `INSERT INTO product_images (product_id, variant_id, image_url, sort_order, is_primary)
             VALUES (?, ?, ?, 0, 1)`, [product.insertId, insertedVariant.insertId, variant.imageUrl],
          );
        }
      }

      if (imageUrl) {
        await connection.execute(
          `INSERT INTO product_images (product_id, variant_id, image_url, sort_order, is_primary)
           VALUES (?, NULL, ?, 0, 1)`,
          [product.insertId, imageUrl],
        );
      }

      await connection.commit();
      transactionStarted = false;

      return res.status(201).json({
        success: true,
        data: { id: String(product.insertId), slug: slug.trim() },
      });
    } catch (error) {
      if (transactionStarted) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          return next(rollbackError);
        }
      }

      if (error.code === 'ER_DUP_ENTRY') {
        return next(createApiError(409, 'PRODUCT_CONFLICT', 'Slug sản phẩm hoặc SKU đã tồn tại.'));
      }

      return next(error);
    } finally {
      if (connection) connection.release();
    }
  }
);
const updateVariantSchema = z.object({
  sku: z.string().trim().min(1).max(80).optional(),
  colorName: z.string().trim().min(1).max(60).optional(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  price: z.number().int().min(0).max(9999999999).optional(),
  salePrice: z.number().int().min(0).max(9999999999).nullable().optional(),
  saleStartsAt: productDateTimeSchema.nullable().optional(),
  saleEndsAt: productDateTimeSchema.nullable().optional(),
  stockQuantity: z.number().int().min(0).max(4294967295).optional(),
  stockChangeReason: z.string().trim().min(3).max(500).optional(),
}).strict().refine(
  (body) => Object.keys(body).some((field) => field !== 'stockChangeReason'),
  'Cần nhập ít nhất một trường muốn cập nhật.'
).superRefine((body, context) => {
  if (body.stockChangeReason !== undefined && body.stockQuantity === undefined) {
    context.addIssue({ code: 'custom', path: ['stockQuantity'], message: 'Lý do chỉ áp dụng khi gửi số lượng tồn kho.' });
  }
});

router.patch(
  '/:productId/variants/:variantId',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({ body: updateVariantSchema }),
  async (req, res, next) => {
    const { productId, variantId } = req.params;
    const { stockChangeReason = "", ...changes } = req.validated.body;
    const validId = /^[1-9]\d{0,19}$/;

    if (!validId.test(productId) || !validId.test(variantId)) {
      return next(createApiError(400, 'INVALID_ID', 'Mã sản phẩm hoặc biến thể không hợp lệ.'));
    }

    try {
      const result = await productInventoryModel.updateVariant(
        productId,
        variantId,
        changes,
        req.auth.user.id,
        stockChangeReason,
        (current) => {
          const nextValues = { ...current, ...changes };
          const saleIssue = {};
          validateSaleWindow(nextValues, { addIssue: (issue) => { saleIssue.error = issue.message; } }, Number(nextValues.price));
          return saleIssue.error || '';
        },
      );
      if (result.notFound) return next(createApiError(404, 'VARIANT_NOT_FOUND', 'Kh\u00f4ng t\u00ecm th\u1ea5y bi\u1ebfn th\u1ec3 c\u1ee7a s\u1ea3n ph\u1ea9m n\u00e0y.'));
      if (result.validationError) return next(createApiError(422, 'INVALID_SALE_WINDOW', result.validationError));
      if (result.reasonRequired) return next(createApiError(422, 'STOCK_CHANGE_REASON_REQUIRED', 'H\u00e3y ghi l\u00fd do khi thay \u0111\u1ed5i s\u1ed1 l\u01b0\u1ee3ng t\u1ed3n kho.'));

      return res.json({ success: true, message: 'Đã cập nhật biến thể.' });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return next(createApiError(409, 'SKU_ALREADY_EXISTS', 'Mã SKU này đã được sử dụng.'));
      next(error);
    }
  }
);
router.get(
  '/inventory/movements',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(250).optional() }).strict() }),
  async (req, res, next) => {
    try {
      const movements = await productInventoryModel.listMovements(req.validated.query.limit);
      return res.json({ success: true, data: { movements } });
    } catch (error) {
      return next(error);
    }
  },
);

const productStatusSchema = z.object({
  status: z.enum(['active', 'hidden']),
}).strict();

router.patch(
  '/:productId/status',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({ body: productStatusSchema }),
  async (req, res, next) => {
    const { productId } = req.params;
    const { status } = req.body;

    if (!/^[1-9]\d{0,19}$/.test(productId)) {
      return next(createApiError(400, 'INVALID_ID', 'Mã sản phẩm không hợp lệ.'));
    }

    try {
      const [result] = await pool.execute(
        'UPDATE products SET status = ? WHERE id = ?',
        [status, productId]
      );

      if (result.affectedRows === 0) {
        const [rows] = await pool.execute(
          'SELECT id FROM products WHERE id = ?',
          [productId]
        );

        if (rows.length === 0) {
          return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'));
        }
      }

      return res.json({ success: true, data: { id: productId, status } });
    } catch (error) {
      next(error);
    }
  }
);
router.get(
  '/:productId',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  validate({ params: adminProductParamsSchema }),
  productController.getAdminProduct,
);

router.get(
  '/',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  async (req, res, next) => {
    try {
      const [products] = await pool.execute(`
        SELECT CAST(p.id AS CHAR) AS id,
               CAST(c.id AS CHAR) AS categoryId,
               c.slug AS categorySlug,
               p.name,
               p.slug,
               p.status,
               c.name AS categoryName
        FROM products AS p
        JOIN categories AS c ON c.id = p.category_id
        ORDER BY p.id DESC
      `);

      return res.json({ success: true, data: products });
    } catch (error) {
      return next(error);
    }
  }
);
router.patch(
  '/:productId',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({
    params: z.object({
      productId: z.string().regex(/^[1-9][0-9]{0,19}$/),
    }),
    body: z.object({
      name: z.string().trim().min(1).max(180).optional(),
      shortDescription: z.string().trim().max(500).optional(),
      description: z.string().trim().max(16000).optional(),
      warrantyMonths: z.number().int().min(1).max(120).optional(),
    }).strict().refine((body) => Object.keys(body).length > 0, {
      message: 'Cần gửi ít nhất một thông tin muốn sửa.',
    }),
  }),
  async (req, res, next) => {
    try {
      const { productId } = req.params;
      const { name, shortDescription, description, warrantyMonths } = req.body;

      const [result] = await pool.execute(
        `UPDATE products
         SET name = COALESCE(?, name),
             short_description = COALESCE(?, short_description),
             description = COALESCE(?, description),
             warranty_months = COALESCE(?, warranty_months)
         WHERE id = ?`,
        [name ?? null, shortDescription ?? null, description ?? null, warrantyMonths ?? null, productId],
      );

      if (result.affectedRows === 0) {
        const [rows] = await pool.execute(
          'SELECT id FROM products WHERE id = ?',
          [productId],
        );
        if (rows.length === 0) {
          return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'));
        }
      }

      return res.json({ success: true, data: { id: productId } });
    } catch (error) {
      return next(error);
    }
  }
);
router.patch(
  '/:productId/classification',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({
    params: z.object({
      productId: z.string().regex(/^[1-9][0-9]{0,19}$/),
    }),
    body: z.object({
      categorySlug: z.string().trim().min(1).max(120).optional(),
      brandSlug: z.string().trim().min(1).max(120).nullable().optional(),
      useCaseSlugs: z.array(
        z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120)
      ).max(50).optional(),
    }).strict().refine((body) => Object.keys(body).length > 0, {
      message: 'Cần chọn ít nhất một thông tin muốn cập nhật.',
    }),
  }),
  async (req, res, next) => {
    let connection;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();

      const { productId } = req.params;
      const { categorySlug, brandSlug, useCaseSlugs } = req.body;
      const [products] = await connection.execute(
        'SELECT id FROM products WHERE id = ? FOR UPDATE',
        [productId],
      );
      if (!products.length) {
        throw createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
      }

      if (categorySlug !== undefined) {
        const [categories] = await connection.execute(
          'SELECT id FROM categories WHERE slug = ?',
          [categorySlug],
        );
        if (!categories.length) {
          throw createApiError(422, 'CATEGORY_NOT_FOUND', 'Danh mục đã chọn chưa tồn tại.');
        }
        await connection.execute(
          'UPDATE products SET category_id = ? WHERE id = ?',
          [categories[0].id, productId],
        );
      }

      if (brandSlug !== undefined) {
        let brandId = null;
        if (brandSlug !== null) {
          const [brands] = await connection.execute(
            'SELECT id FROM brands WHERE slug = ?',
            [brandSlug],
          );
          if (!brands.length) {
            throw createApiError(422, 'BRAND_NOT_FOUND', 'Thương hiệu đã chọn chưa tồn tại.');
          }
          brandId = brands[0].id;
        }
        await connection.execute(
          'UPDATE products SET brand_id = ? WHERE id = ?',
          [brandId, productId],
        );
      }

      if (useCaseSlugs !== undefined) {
        const slugs = [...new Set(useCaseSlugs)];
        let useCases = [];
        if (slugs.length) {
          const placeholders = slugs.map(() => '?').join(', ');
          [useCases] = await connection.execute(
            `SELECT id FROM use_cases WHERE slug IN (${placeholders})`,
            slugs,
          );
          if (useCases.length !== slugs.length) {
            throw createApiError(422, 'USE_CASE_NOT_FOUND', 'Có nhu cầu sử dụng chưa tồn tại.');
          }
        }

        await connection.execute(
          'DELETE FROM product_use_cases WHERE product_id = ?',
          [productId],
        );
        for (const useCase of useCases) {
          await connection.execute(
            'INSERT INTO product_use_cases (product_id, use_case_id) VALUES (?, ?)',
            [productId, useCase.id],
          );
        }
      }

      await connection.commit();
      return res.json({ success: true, data: { id: productId } });
    } catch (error) {
      if (connection) await connection.rollback();
      return next(error);
    } finally {
      if (connection) connection.release();
    }
  }
);
router.patch(
  '/:productId/specifications',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({
    params: z.object({
      productId: z.string().regex(/^[1-9][0-9]{0,19}$/),
    }),
    body: z.object({
      specifications: z.array(
        z.tuple([
          z.string().trim().min(1).max(120),
          z.string().trim().min(1).max(500),
        ]),
      ).max(100),
    }).strict(),
  }),
  async (req, res, next) => {
    try {
      const { productId } = req.params;
      const { specifications } = req.body;

      const [result] = await pool.execute(
        'UPDATE products SET specifications = ? WHERE id = ?',
        [JSON.stringify(specifications), productId],
      );

      if (result.affectedRows === 0) {
        const [rows] = await pool.execute(
          'SELECT id FROM products WHERE id = ?',
          [productId],
        );
        if (!rows.length) {
          return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'));
        }
      }

      return res.json({ success: true, data: { id: productId, specifications } });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  '/:productId/variants',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({
    params: z.object({
      productId: z.string().regex(/^[1-9][0-9]{0,19}$/),
    }),
    body: z.object({
      sku: z.string().trim().min(1).max(80),
      colorName: z.string().trim().min(1).max(60),
      colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
      price: z.number().int().min(0).max(9999999999),
      salePrice: z.number().int().min(0).max(9999999999).nullable().optional(),
      saleStartsAt: productDateTimeSchema.nullable().optional(),
      saleEndsAt: productDateTimeSchema.nullable().optional(),
      stockQuantity: z.number().int().min(0).max(4294967295),
      imageUrl: productImageUrlSchema.optional(),
    }).strict().superRefine((value, context) => validateSaleWindow(value, context)),
  }),
  async (req, res, next) => {
    let connection;
    try {
      const { productId } = req.params;
      const { sku, colorName, colorHex, price, salePrice, saleStartsAt, saleEndsAt, stockQuantity, imageUrl } = req.validated.body;

      connection = await pool.getConnection();
      await connection.beginTransaction();
      const [result] = await connection.execute(
        `INSERT INTO product_variants
           (product_id, sku, color_name, color_hex, price, sale_price, sale_starts_at, sale_ends_at, stock_quantity, status)
         SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, 'active'
         FROM products
         WHERE id = ?`,
        [sku, colorName, colorHex ?? null, price, salePrice ?? null,
          saleStartsAt ? `${saleStartsAt.replace('T', ' ')}:00` : null,
          saleEndsAt ? `${saleEndsAt.replace('T', ' ')}:00` : null, stockQuantity, productId],
      );

      if (result.affectedRows === 0) {
        await connection.rollback();
        return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'));
      }

      await recordInitialStock(connection, productId, result.insertId, stockQuantity, req.auth.user.id);

      if (imageUrl) {
        await connection.execute(
          `INSERT INTO product_images (product_id, variant_id, image_url, sort_order, is_primary)
           VALUES (?, ?, ?, 0, 1)`, [productId, result.insertId, imageUrl],
        );
      }

      await connection.commit();
      return res.status(201).json({
        success: true,
        data: { id: String(result.insertId), productId, sku },
      });
    } catch (error) {
      if (connection) await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') {
        return next(createApiError(409, 'SKU_ALREADY_EXISTS', 'Mã SKU này đã được sử dụng.'));
      }
      return next(error);
    } finally { if (connection) connection.release(); }
  }
);
const imageParamsSchema = z.object({ productId: z.string().regex(/^[1-9][0-9]{0,19}$/) });
const imageFieldsSchema = z.object({
  variantId: z.string().regex(/^[1-9][0-9]{0,19}$/).nullable().optional(),
  altText: z.string().trim().max(250).optional(),
  isPrimary: z.enum(['true', 'false']).optional(),
}).strict();
router.get(
  '/:productId/images',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  validate({ params: imageParamsSchema }),
  async (req, res, next) => {
    try {
      const [products] = await pool.execute('SELECT id FROM products WHERE id = ? LIMIT 1', [req.params.productId]);
      if (!products.length) return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'));
      const [images] = await pool.execute(
        `SELECT CAST(id AS CHAR) AS id, CAST(variant_id AS CHAR) AS variantId,
           image_url AS imageUrl, alt_text AS altText, sort_order AS sortOrder, is_primary AS isPrimary
         FROM product_images WHERE product_id = ? ORDER BY variant_id IS NOT NULL, variant_id, sort_order, id`,
        [req.params.productId],
      );
      return res.json({ success: true, data: { images } });
    } catch (error) { return next(error); }
  },
);
router.post(
  '/:productId/images',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({ params: imageParamsSchema }),
  uploadProductImage,
  async (req, res, next) => {
    const parsed = imageFieldsSchema.safeParse(req.body || {});
    if (!parsed.success) return next(createApiError(400, 'INVALID_IMAGE_FIELDS', 'Thông tin ảnh sản phẩm chưa hợp lệ.'));
    let stored;
    let connection;
    try {
      stored = await saveProductImage(req.file);
      connection = await pool.getConnection();
      await connection.beginTransaction();
      const { productId } = req.params;
      const variantId = parsed.data.variantId || null;
      const [products] = await connection.execute('SELECT id FROM products WHERE id = ? LIMIT 1 FOR UPDATE', [productId]);
      if (!products.length) throw createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
      if (variantId) {
        const [variants] = await connection.execute(
          'SELECT id FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1', [variantId, productId],
        );
        if (!variants.length) throw createApiError(404, 'VARIANT_NOT_FOUND', 'Biến thể không thuộc sản phẩm này.');
      }
      const isPrimary = parsed.data.isPrimary === 'true';
      if (isPrimary) await connection.execute(
        'UPDATE product_images SET is_primary = FALSE WHERE product_id = ? AND variant_id <=> ?', [productId, variantId],
      );
      const [orderRows] = await connection.execute(
        'SELECT COALESCE(MAX(sort_order), -10) + 10 AS sortOrder FROM product_images WHERE product_id = ? AND variant_id <=> ?',
        [productId, variantId],
      );
      const [inserted] = await connection.execute(
        `INSERT INTO product_images (product_id, variant_id, image_url, alt_text, sort_order, is_primary)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [productId, variantId, stored.url, parsed.data.altText || null, orderRows[0].sortOrder, isPrimary],
      );
      await connection.commit();
      return res.status(201).json({ success: true, data: { image: {
        id: String(inserted.insertId), variantId, imageUrl: stored.url,
        altText: parsed.data.altText || null, sortOrder: Number(orderRows[0].sortOrder), isPrimary,
      } } });
    } catch (error) {
      if (connection) await connection.rollback();
      if (stored) await removeStoredProductImage(stored.url).catch(() => {});
      return next(error);
    } finally { if (connection) connection.release(); }
  },
);
const imageUpdateSchema = z.object({
  altText: z.string().trim().max(250).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isPrimary: z.boolean().optional(),
}).strict().refine((body) => Object.keys(body).length > 0, 'Cần nhập ít nhất một trường ảnh muốn cập nhật.');
router.patch(
  '/:productId/images/:imageId',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({ params: z.object({ productId: imageParamsSchema.shape.productId, imageId: z.string().regex(/^[1-9][0-9]{0,19}$/) }), body: imageUpdateSchema }),
  async (req, res, next) => {
    let connection;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        'SELECT id, variant_id FROM product_images WHERE id = ? AND product_id = ? LIMIT 1 FOR UPDATE',
        [req.params.imageId, req.params.productId],
      );
      if (!rows.length) throw createApiError(404, 'PRODUCT_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh của sản phẩm.');
      const image = rows[0];
      const { altText, sortOrder, isPrimary } = req.validated.body;
      if (isPrimary === true) await connection.execute(
        'UPDATE product_images SET is_primary = FALSE WHERE product_id = ? AND variant_id <=> ? AND id <> ?',
        [req.params.productId, image.variant_id, req.params.imageId],
      );
      const assignments = [];
      const values = [];
      for (const [field, column] of [['altText', 'alt_text'], ['sortOrder', 'sort_order'], ['isPrimary', 'is_primary']]) {
        if (req.validated.body[field] === undefined) continue;
        assignments.push(`${column} = ?`);
        values.push(field === 'altText' ? (altText || null) : req.validated.body[field]);
      }
      values.push(req.params.imageId, req.params.productId);
      await connection.execute(`UPDATE product_images SET ${assignments.join(', ')} WHERE id = ? AND product_id = ?`, values);
      await connection.commit();
      return res.json({ success: true, data: { id: req.params.imageId } });
    } catch (error) {
      if (connection) await connection.rollback();
      return next(error);
    } finally { if (connection) connection.release(); }
  },
);
router.delete(
  '/:productId/images/:imageId',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({ params: z.object({ productId: imageParamsSchema.shape.productId, imageId: z.string().regex(/^[1-9][0-9]{0,19}$/) }) }),
  async (req, res, next) => {
    let connection;
    let image;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        'SELECT image_url, variant_id, is_primary FROM product_images WHERE id = ? AND product_id = ? LIMIT 1 FOR UPDATE',
        [req.params.imageId, req.params.productId],
      );
      if (!rows.length) throw createApiError(404, 'PRODUCT_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh của sản phẩm.');
      image = rows[0];
      await connection.execute('DELETE FROM product_images WHERE id = ? AND product_id = ?', [req.params.imageId, req.params.productId]);
      if (image.is_primary) {
        const [nextImages] = await connection.execute(
          `SELECT id FROM product_images WHERE product_id = ? AND variant_id <=> ? ORDER BY sort_order, id LIMIT 1`,
          [req.params.productId, image.variant_id],
        );
        if (nextImages[0]) await connection.execute('UPDATE product_images SET is_primary = TRUE WHERE id = ?', [nextImages[0].id]);
      }
      await connection.commit();
      await removeStoredProductImage(image.image_url);
      return res.json({ success: true, data: { id: req.params.imageId } });
    } catch (error) {
      if (connection) await connection.rollback();
      return next(error);
    } finally { if (connection) connection.release(); }
  },
);
router.put(
  '/:productId/image',
  requireAuthSession,
  authorizeRoles('admin', 'product_content_staff'),
  requireTrustedOrigin,
  validate({
    params: z.object({
      productId: z.string().regex(/^[1-9][0-9]{0,19}$/),
    }),
    body: z.object({
      variantId: z.string().regex(/^[1-9][0-9]{0,19}$/).optional(),
      imageUrl: productImageUrlSchema,
    }).strict(),
  }),
  async (req, res, next) => {
    const { productId } = req.params;
    const { variantId = null, imageUrl } = req.body;
    let connection;

    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();

      const [products] = await connection.execute(
        'SELECT id FROM products WHERE id = ? FOR UPDATE',
        [productId],
      );
      if (!products.length) {
        throw createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
      }

      if (variantId !== null) {
        const [variants] = await connection.execute(
          'SELECT id FROM product_variants WHERE id = ? AND product_id = ?',
          [variantId, productId],
        );
        if (!variants.length) {
          throw createApiError(404, 'VARIANT_NOT_FOUND', 'Sản phẩm này không có biến thể đã chọn.');
        }
      }

      // variant_id bằng NULL là ảnh chung của sản phẩm.
      const [images] = await connection.execute(
        `SELECT id FROM product_images
         WHERE product_id = ? AND variant_id <=> ? AND is_primary = 1
         ORDER BY sort_order, id LIMIT 1`,
        [productId, variantId],
      );

      if (images.length) {
        await connection.execute(
          'UPDATE product_images SET image_url = ? WHERE id = ?',
          [imageUrl, images[0].id],
        );
      } else {
        await connection.execute(
          `INSERT INTO product_images
             (product_id, variant_id, image_url, sort_order, is_primary)
           VALUES (?, ?, ?, 0, 1)`,
          [productId, variantId, imageUrl],
        );
      }

      await connection.commit();
      return res.json({ success: true, data: { productId, variantId, imageUrl } });
    } catch (error) {
      if (connection) await connection.rollback();
      return next(error);
    } finally {
      if (connection) connection.release();
    }
  }
);
router.productAdminSchemas = Object.freeze({ createProductSchema, updateVariantSchema, variantSchema });
module.exports = router;
