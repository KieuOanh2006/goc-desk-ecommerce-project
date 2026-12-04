const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createCustomerActivityModel } = require('./customer-activity.model');
const {
  favoriteParamsSchema,
  moderateReviewSchema,
  productParamsSchema,
  reviewIdParamsSchema,
  reviewInputSchema,
  reviewListQuerySchema,
  viewedProductSchema,
} = require('./customer-activity.schemas');

function createProductReviewRouter({ model = createCustomerActivityModel() } = {}) {
  const router = express.Router();
  router.get('/:productSlug/reviews', validate({ params: productParamsSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await model.listReviews(req.validated.params.productSlug) }); }
    catch (error) { return next(error); }
  });
  return router;
}

function createMemberActivityRouter({ model = createCustomerActivityModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('member'));
  router.get('/favorites', async (req, res, next) => {
    try { return res.json({ success: true, data: { favorites: await model.listFavorites(req.auth.user.id) } }); }
    catch (error) { return next(error); }
  });
  router.post('/favorites/:productSlug', requireTrustedOrigin, validate({ params: favoriteParamsSchema }), async (req, res, next) => {
    try {
      const result = await model.addFavorite(req.auth.user.id, req.validated.params.productSlug);
      if (result.error === 'PRODUCT_NOT_FOUND') return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang bán.'));
      return res.status(201).json({ success: true, data: { favorite: result } });
    } catch (error) { return next(error); }
  });
  router.delete('/favorites/:productSlug', requireTrustedOrigin, validate({ params: favoriteParamsSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await model.removeFavorite(req.auth.user.id, req.validated.params.productSlug) }); }
    catch (error) { return next(error); }
  });
  router.get('/viewed-products', async (req, res, next) => {
    try { return res.json({ success: true, data: { products: await model.listViewedProducts(req.auth.user.id) } }); }
    catch (error) { return next(error); }
  });
  router.post('/viewed-products', requireTrustedOrigin, validate({ body: viewedProductSchema }), async (req, res, next) => {
    try {
      const result = await model.recordView(req.auth.user.id, req.validated.body.productSlug, req.validated.body.variantId || null);
      if (result.error === 'PRODUCT_NOT_FOUND') return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang bán.'));
      if (result.error === 'VARIANT_NOT_FOUND') return next(createApiError(422, 'VARIANT_NOT_FOUND', 'Biến thể không thuộc sản phẩm đang xem.'));
      return res.status(201).json({ success: true, data: { view: result } });
    } catch (error) { return next(error); }
  });
  router.get('/reviews/:productSlug', validate({ params: productParamsSchema }), async (req, res, next) => {
    try {
      const result = await model.getReviewEligibility(req.auth.user.id, req.validated.params.productSlug);
      if (!result) return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.'));
      return res.json({ success: true, data: result });
    } catch (error) { return next(error); }
  });
  router.delete('/viewed-products', requireTrustedOrigin, async (req, res, next) => {
    try { return res.json({ success: true, data: await model.clearViewedProducts(req.auth.user.id) }); }
    catch (error) { return next(error); }
  });
  return router;
}

function createMemberProductActivityRouter({ model = createCustomerActivityModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.post('/:productSlug/reviews', authenticate, authorizeRoles('member'), requireTrustedOrigin, validate({ params: productParamsSchema, body: reviewInputSchema }), async (req, res, next) => {
    try {
      const result = await model.createReview(req.auth.user.id, req.validated.params.productSlug, req.validated.body);
      if (result.error === 'PRODUCT_NOT_FOUND') return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang bán.'));
      if (result.error === 'PURCHASE_REQUIRED') return next(createApiError(403, 'PURCHASE_REQUIRED', 'Bạn cần mua và nhận sản phẩm trước khi gửi đánh giá.'));
      if (result.error === 'REVIEW_PENDING') return next(createApiError(409, 'REVIEW_PENDING', 'Đánh giá của bạn đang chờ duyệt.'));
      if (result.error === 'REVIEW_ALREADY_EXISTS') return next(createApiError(409, 'REVIEW_ALREADY_EXISTS', 'Tài khoản đã gửi đánh giá cho sản phẩm này.'));
      return res.status(201).json({ success: true, data: { review: result } });
    } catch (error) { return next(error); }
  });
  router.post('/:productSlug/view', authenticate, authorizeRoles('member'), requireTrustedOrigin, validate({ params: productParamsSchema, body: viewedProductSchema.omit({ productSlug: true }) }), async (req, res, next) => {
    try {
      const result = await model.recordView(req.auth.user.id, req.validated.params.productSlug, req.validated.body.variantId || null);
      if (result.error === 'PRODUCT_NOT_FOUND') return next(createApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang bán.'));
      if (result.error === 'VARIANT_NOT_FOUND') return next(createApiError(422, 'VARIANT_NOT_FOUND', 'Biến thể không thuộc sản phẩm đang xem.'));
      return res.status(201).json({ success: true, data: { view: result } });
    } catch (error) { return next(error); }
  });
  return router;
}

function createAdminReviewRouter({ model = createCustomerActivityModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'product_content_staff'));
  router.get('/', validate({ query: reviewListQuerySchema }), async (req, res, next) => {
    try {
      const page = await model.listAdminReviews(req.validated.query);
      const result = Array.isArray(page)
        ? { reviews: page, hasMore: false, beforeId: null }
        : { reviews: page.reviews || [], hasMore: Boolean(page.hasMore), beforeId: page.beforeId || null };
      return res.json({ success: true, data: result });
    }
    catch (error) { return next(error); }
  });
  router.patch('/:reviewId', requireTrustedOrigin, validate({ params: reviewIdParamsSchema, body: moderateReviewSchema }), async (req, res, next) => {
    try {
      const result = await model.moderateReview(req.validated.params.reviewId, req.auth.user.id, req.validated.body);
      if (!result) return next(createApiError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá.'));
      if (result.error === 'REVIEW_STATUS_CONFLICT') return next(createApiError(409, 'REVIEW_STATUS_CONFLICT', '\u0110\u00E1nh gi\u00E1 \u0111\u00E3 thay \u0111\u1ED5i tr\u1EA1ng th\u00E1i. H\u00E3y t\u1EA3i l\u1EA1i danh s\u00E1ch.'));
      if (result.error === 'REVIEW_PURCHASE_NOT_VERIFIED') return next(createApiError(409, 'REVIEW_PURCHASE_NOT_VERIFIED', 'Chỉ có thể duyệt đánh giá đã xác minh đơn hàng giao thành công.'));
      return res.json({ success: true, data: { review: result } });
    } catch (error) { return next(error); }
  });
  return router;
}

module.exports = {
  createAdminReviewRouter,
  createMemberActivityRouter,
  createMemberProductActivityRouter,
  createProductReviewRouter,
};
