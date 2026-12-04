const pool = require('../../config/database');

function parseJson(value) {
  if (typeof value !== 'string') return value || {};
  try { return JSON.parse(value); } catch { return {}; }
}

function createCustomerActivityModel(database = pool) {
  async function productSummary(slug) {
    const [rows] = await database.execute(
      `SELECT CAST(p.id AS CHAR) AS id, p.slug, p.name, p.short_description AS shortDescription,
        (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND i.variant_id IS NULL
         ORDER BY i.is_primary DESC, i.sort_order, i.id LIMIT 1) AS imageUrl,
        (SELECT MIN(CASE WHEN pv.sale_price IS NOT NULL
           AND (pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP)
           AND (pv.sale_ends_at IS NULL OR pv.sale_ends_at >= CURRENT_TIMESTAMP)
           THEN pv.sale_price ELSE pv.price END)
         FROM product_variants pv WHERE pv.product_id = p.id AND pv.status = 'active') AS effectivePrice
       FROM products p WHERE p.slug = ? AND p.status = 'active' LIMIT 1`, [slug],
    );
    const row = rows[0];
    return row ? { ...row, effectivePrice: row.effectivePrice == null ? null : String(row.effectivePrice) } : null;
  }

  async function listFavorites(userId) {
    const [rows] = await database.execute(
      `SELECT CAST(p.id AS CHAR) AS id, p.slug, p.name, p.short_description AS shortDescription,
        (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND i.variant_id IS NULL
         ORDER BY i.is_primary DESC, i.sort_order, i.id LIMIT 1) AS imageUrl,
        (SELECT MIN(CASE WHEN pv.sale_price IS NOT NULL
           AND (pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP)
           AND (pv.sale_ends_at IS NULL OR pv.sale_ends_at >= CURRENT_TIMESTAMP)
           THEN pv.sale_price ELSE pv.price END)
         FROM product_variants pv WHERE pv.product_id = p.id AND pv.status = 'active') AS effectivePrice,
        cf.created_at AS savedAt
       FROM customer_favorites cf JOIN products p ON p.id = cf.product_id
       WHERE cf.user_id = ? AND p.status = 'active' ORDER BY cf.created_at DESC, cf.id DESC LIMIT 200`,
      [userId],
    );
    return rows.map((row) => ({ ...row, effectivePrice: row.effectivePrice == null ? null : String(row.effectivePrice) }));
  }

  async function addFavorite(userId, slug) {
    const product = await productSummary(slug);
    if (!product) return { error: 'PRODUCT_NOT_FOUND' };
    await database.execute('INSERT IGNORE INTO customer_favorites (user_id, product_id) VALUES (?, ?)', [userId, product.id]);
    return { productId: product.id, productSlug: product.slug };
  }

  async function removeFavorite(userId, slug) {
    const [result] = await database.execute(
      `DELETE cf FROM customer_favorites cf JOIN products p ON p.id = cf.product_id
       WHERE cf.user_id = ? AND p.slug = ?`, [userId, slug],
    );
    return { removed: result.affectedRows > 0 };
  }

  async function recordView(userId, slug, variantId = null) {
    const [products] = await database.execute(
      `SELECT p.id FROM products p WHERE p.slug = ? AND p.status = 'active' LIMIT 1`, [slug],
    );
    if (!products[0]) return { error: 'PRODUCT_NOT_FOUND' };
    if (variantId) {
      const [variants] = await database.execute(
        `SELECT id FROM product_variants WHERE id = ? AND product_id = ? AND status = 'active' LIMIT 1`,
        [variantId, products[0].id],
      );
      if (!variants[0]) return { error: 'VARIANT_NOT_FOUND' };
    }
    const [recent] = await database.execute(
      `SELECT id FROM product_views WHERE user_id = ? AND product_id = ?
       AND ((variant_id = ?) OR (variant_id IS NULL AND ? IS NULL))
       AND viewed_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE) LIMIT 1`,
      [userId, products[0].id, variantId, variantId],
    );
    if (!recent[0]) {
      await database.execute('INSERT INTO product_views (user_id, product_id, variant_id) VALUES (?, ?, ?)',
        [userId, products[0].id, variantId]);
    }
    return { productId: String(products[0].id), productSlug: slug, recorded: !recent[0] };
  }

  async function listViewedProducts(userId) {
    const [rows] = await database.execute(
      `SELECT CAST(p.id AS CHAR) AS id, p.slug, p.name, p.short_description AS shortDescription,
        (SELECT i.image_url FROM product_images i WHERE i.product_id = p.id AND i.variant_id IS NULL
         ORDER BY i.is_primary DESC, i.sort_order, i.id LIMIT 1) AS imageUrl,
        (SELECT MIN(CASE WHEN pv.sale_price IS NOT NULL
           AND (pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP)
           AND (pv.sale_ends_at IS NULL OR pv.sale_ends_at >= CURRENT_TIMESTAMP)
           THEN pv.sale_price ELSE pv.price END)
         FROM product_variants pv WHERE pv.product_id = p.id AND pv.status = 'active') AS effectivePrice,
        latest.viewed_at AS viewedAt
       FROM (
         SELECT product_id, MAX(viewed_at) AS viewed_at FROM product_views
         WHERE user_id = ? GROUP BY product_id
       ) latest JOIN products p ON p.id = latest.product_id
       WHERE p.status = 'active' ORDER BY latest.viewed_at DESC LIMIT 100`, [userId],
    );
    return rows.map((row) => ({ ...row, effectivePrice: row.effectivePrice == null ? null : String(row.effectivePrice) }));
  }

  async function clearViewedProducts(userId) {
    const [result] = await database.execute('DELETE FROM product_views WHERE user_id = ?', [userId]);
    return { deletedCount: result.affectedRows };
  }

  async function listReviews(slug) {
    const [summaryRows] = await database.execute(
      `SELECT COUNT(*) AS review_count, AVG(pr.rating) AS average_rating
       FROM product_reviews pr JOIN products p ON p.id = pr.product_id
       WHERE p.slug = ? AND p.status = 'active' AND pr.moderation_status = 'approved'
         AND pr.purchase_verified = TRUE`, [slug],
    );
    const [rows] = await database.execute(
      `SELECT CAST(pr.id AS CHAR) AS id, pr.rating, pr.title, pr.comment, pr.admin_response AS adminResponse,
        pr.created_at AS createdAt, TRUE AS verifiedPurchase
       FROM product_reviews pr JOIN products p ON p.id = pr.product_id
       WHERE p.slug = ? AND p.status = 'active' AND pr.moderation_status = 'approved'
         AND pr.purchase_verified = TRUE
       ORDER BY pr.created_at DESC, pr.id DESC LIMIT 100`, [slug],
    );
    const summary = summaryRows[0] || {};
    return {
      count: Number(summary.review_count || 0),
      averageRating: summary.average_rating == null ? null : Number(summary.average_rating),
      reviews: rows,
    };
  }

  async function getReviewEligibility(userId, slug) {
    const [products] = await database.execute(
      `SELECT p.id, p.name FROM products p WHERE p.slug = ? LIMIT 1`, [slug],
    );
    const product = products[0];
    if (!product) return null;
    const [orderItems] = await database.execute(
      `SELECT CAST(oi.id AS CHAR) AS id, oi.product_name_snapshot AS productName,
        oi.sku_snapshot AS sku, oi.color_name_snapshot AS colorName, o.updated_at AS deliveredAt
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = ? AND o.order_status = 'delivered' AND oi.product_id = ?
       ORDER BY o.updated_at DESC, oi.id DESC`, [userId, product.id],
    );
    const [reviews] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, moderation_status AS moderationStatus,
        rejection_reason AS rejectionReason, CAST(order_item_id AS CHAR) AS orderItemId,
        review_bonus_points AS reviewBonusPoints
       FROM product_reviews WHERE product_id = ? AND user_id = ? LIMIT 1`, [product.id, userId],
    );
    const [rules] = await database.execute(
      `SELECT parameters FROM loyalty_rules WHERE code = 'review_bonus' AND is_active = TRUE LIMIT 1`,
    );
    const bonus = parseJson(rules[0]?.parameters);
    const review = reviews[0] || null;
    return {
      product: { slug, name: product.name },
      eligible: orderItems.length > 0,
      orderItems,
      review: review ? { ...review } : null,
      bonusPoints: review
        ? Number(review.reviewBonusPoints) || 0
        : Number.isSafeInteger(Number(bonus.points)) && Number(bonus.points) > 0 ? Number(bonus.points) : 0,
    };
  }

  async function createReview(userId, slug, input) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [products] = await connection.execute(
        `SELECT p.id FROM products p WHERE p.slug = ? LIMIT 1 FOR UPDATE`, [slug],
      );
      if (!products[0]) { await connection.rollback(); return { error: 'PRODUCT_NOT_FOUND' }; }
      const productId = products[0].id;
      const [purchases] = await connection.execute(
        `SELECT oi.id FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE oi.id = ? AND oi.product_id = ? AND o.user_id = ? AND o.order_status = 'delivered'
         LIMIT 1 FOR UPDATE`, [input.orderItemId, productId, userId],
      );
      if (!purchases[0]) { await connection.rollback(); return { error: 'PURCHASE_REQUIRED' }; }
      const [existingRows] = await connection.execute(
        `SELECT id, moderation_status, review_bonus_points FROM product_reviews
         WHERE product_id = ? AND user_id = ? LIMIT 1 FOR UPDATE`, [productId, userId],
      );
      const existing = existingRows[0];
      if (existing && existing.moderation_status !== 'rejected') {
        await connection.rollback();
        return { error: existing.moderation_status === 'pending' ? 'REVIEW_PENDING' : 'REVIEW_ALREADY_EXISTS' };
      }
      if (existing) {
        await connection.execute(
          `UPDATE product_reviews SET order_item_id = ?, purchase_verified = TRUE, rating = ?, title = ?, comment = ?,
           moderation_status = 'pending', rejection_reason = NULL WHERE id = ?`,
          [purchases[0].id, input.rating, input.title || null, input.comment || null, existing.id],
        );
        await connection.commit();
        return { id: String(existing.id), rating: input.rating, moderationStatus: 'pending', bonusPoints: Number(existing.review_bonus_points), resubmitted: true };
      }
      const [rules] = await connection.execute(
        `SELECT parameters FROM loyalty_rules WHERE code = 'review_bonus' AND is_active = TRUE LIMIT 1`,
      );
      const parameters = parseJson(rules[0]?.parameters);
      const points = Number.isSafeInteger(Number(parameters.points)) && Number(parameters.points) > 0 ? Number(parameters.points) : 0;
      const [result] = await connection.execute(
        `INSERT INTO product_reviews (product_id, user_id, order_item_id, purchase_verified, review_bonus_points,
          rating, title, comment, moderation_status)
         VALUES (?, ?, ?, TRUE, ?, ?, ?, ?, 'pending')`,
        [productId, userId, purchases[0].id, points, input.rating, input.title || null, input.comment || null],
      );
      await connection.commit();
      return { id: String(result.insertId), rating: input.rating, moderationStatus: 'pending', bonusPoints: points };
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return { error: 'REVIEW_ALREADY_EXISTS' };
      throw error;
    } finally { connection.release(); }
  }

  async function listAdminReviews({ status = 'pending', limit = 50, beforeId = null } = {}) {
    const conditions = [];
    const params = [];
    if (status) { conditions.push('pr.moderation_status = ?'); params.push(status); }
    if (beforeId) { conditions.push('pr.id < ?'); params.push(beforeId); }
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const [rows] = await database.execute(
      `SELECT CAST(pr.id AS CHAR) AS id, CAST(p.id AS CHAR) AS productId, p.slug AS productSlug, p.name AS productName,
        CAST(u.id AS CHAR) AS userId, u.full_name AS memberName, pr.rating, pr.title, pr.comment,
        pr.moderation_status AS moderationStatus, pr.admin_response AS adminResponse,
        pr.rejection_reason AS rejectionReason, pr.purchase_verified AS purchaseVerified,
        CAST(pr.order_item_id AS CHAR) AS orderItemId, pr.review_bonus_points AS bonusPoints,
        oi.sku_snapshot AS purchasedSku, oi.color_name_snapshot AS purchasedVariant,
        pr.created_at AS createdAt
       FROM product_reviews pr JOIN products p ON p.id = pr.product_id JOIN users u ON u.id = pr.user_id
       LEFT JOIN order_items oi ON oi.id = pr.order_item_id
       ${where} ORDER BY pr.id DESC LIMIT ?`, [...params, limit + 1],
    );
    const reviews = rows.slice(0, limit);
    return { reviews, hasMore: rows.length > limit, beforeId: reviews.at(-1)?.id || null };
  }

  async function moderateReview(reviewId, actorUserId, { moderationStatus, adminResponse, rejectionReason }) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT id, user_id, moderation_status, purchase_verified, review_bonus_points
         FROM product_reviews WHERE id = ? LIMIT 1 FOR UPDATE`, [reviewId],
      );
      const review = rows[0];
      if (!review) { await connection.rollback(); return null; }
      if (review.moderation_status !== 'pending') {
        if (review.moderation_status === moderationStatus) {
          await connection.rollback();
          return { id: String(reviewId), moderationStatus, awardedPoints: 0, replayed: true };
        }
        await connection.rollback();
        return { error: 'REVIEW_STATUS_CONFLICT', currentStatus: review.moderation_status };
      }
      if (moderationStatus === 'approved' && !review.purchase_verified) {
        await connection.rollback(); return { error: 'REVIEW_PURCHASE_NOT_VERIFIED' };
      }
      await connection.execute(
        `UPDATE product_reviews SET moderation_status = ?, rejection_reason = ?,
         admin_response = COALESCE(?, admin_response),
         responded_by_user_id = CASE WHEN ? IS NULL THEN responded_by_user_id ELSE ? END,
         responded_at = CASE WHEN ? IS NULL THEN responded_at ELSE CURRENT_TIMESTAMP END
         WHERE id = ?`,
        [moderationStatus, moderationStatus === 'rejected' ? rejectionReason : null,
          adminResponse ?? null, adminResponse ?? null, actorUserId, adminResponse ?? null, reviewId],
      );
      let awardedPoints = 0;
      if (moderationStatus === 'approved' && Number(review.review_bonus_points) > 0) {
        const [ledger] = await connection.execute(
          `INSERT IGNORE INTO point_transactions (user_id, review_id, transaction_type, points_delta, description, created_by_user_id)
           VALUES (?, ?, 'review_bonus', ?, ?, ?)`,
          [review.user_id, reviewId, review.review_bonus_points,
            `Thưởng ${review.review_bonus_points} điểm cho đánh giá sản phẩm đã được duyệt.`, actorUserId],
        );
        if (ledger.affectedRows === 1) {
          await connection.execute('UPDATE users SET points_balance = points_balance + ? WHERE id = ?',
            [review.review_bonus_points, review.user_id]);
          awardedPoints = Number(review.review_bonus_points);
        }
      }
      await connection.commit();
      return { id: String(reviewId), moderationStatus, awardedPoints };
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }

  return {
    addFavorite,
    clearViewedProducts,
    createReview,
    getReviewEligibility,
    listAdminReviews,
    listFavorites,
    listReviews,
    listViewedProducts,
    moderateReview,
    recordView,
    removeFavorite,
  };
}

module.exports = { createCustomerActivityModel };
