const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createCartModel } = require('./cart.model');
const { createOrdersModel } = require('../orders/orders.model');
const {
  addCartItemSchema,
  cartItemParamsSchema,
  cartVoucherPreviewSchema,
  mergeCartSchema,
  updateCartItemSchema,
} = require('./cart.schemas');

function createCartRouter({
  model = createCartModel(), ordersModel = createOrdersModel(), authenticate = requireAuthSession,
} = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('member'));

  async function readCart(req, res, next) {
    try {
      const cart = await model.list(req.auth.user.id);
      return res.json({ success: true, data: { cart } });
    } catch (error) {
      return next(error);
    }
  }

  async function writeCart(req, res, next, operation) {
    try {
      const result = await operation();
      if (result.error === 'MEMBER_NOT_FOUND') {
        return next(createApiError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.'));
      }
      if (result.error === 'VARIANT_NOT_AVAILABLE') {
        return next(createApiError(409, 'VARIANT_NOT_AVAILABLE', 'Một sản phẩm trong giỏ không còn được bán.', { variantId: result.variantId }));
      }
      if (result.error === 'INSUFFICIENT_STOCK') {
        return next(createApiError(409, 'INSUFFICIENT_STOCK', 'Số lượng yêu cầu vượt tồn kho hiện có.', {
          variantId: result.variantId, available: result.available, current: result.current,
        }));
      }
      if (result.error === 'INVALID_QUANTITY') {
        return next(createApiError(422, 'INVALID_QUANTITY', 'Mỗi biến thể tối đa 99 sản phẩm.', { variantId: result.variantId }));
      }
      const cart = await model.list(req.auth.user.id);
      return res.json({ success: true, message: 'Đã cập nhật giỏ hàng.', data: { cart } });
    } catch (error) {
      return next(error);
    }
  }

  router.get('/', readCart);
  router.post('/voucher-preview', requireTrustedOrigin, validate({ body: cartVoucherPreviewSchema }), async (req, res, next) => {
    try {
      const result = await ordersModel.previewVoucher(req.auth.user.id, req.validated.body.voucherCode);
      const errors = {
        MEMBER_NOT_FOUND: [404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.'],
        CART_EMPTY: [409, 'CART_EMPTY', 'Giỏ hàng chưa có sản phẩm.'],
        CART_ITEM_UNAVAILABLE: [409, 'CART_ITEM_UNAVAILABLE', 'Một sản phẩm trong giỏ không còn được bán.'],
        INSUFFICIENT_STOCK: [409, 'INSUFFICIENT_STOCK', 'Số lượng trong giỏ vượt tồn kho hiện có.'],
        VOUCHER_UNAVAILABLE: [422, 'VOUCHER_UNAVAILABLE', 'Mã ưu đãi không hợp lệ hoặc đã hết hạn.'],
        VOUCHER_MINIMUM_NOT_MET: [422, 'VOUCHER_MINIMUM_NOT_MET', 'Đơn hàng chưa đạt giá trị tối thiểu của mã ưu đãi.'],
        VOUCHER_USAGE_LIMIT: [409, 'VOUCHER_USAGE_LIMIT', 'Mã ưu đãi đã hết lượt sử dụng.'],
        VOUCHER_USER_LIMIT: [409, 'VOUCHER_USER_LIMIT', 'Tài khoản đã dùng hết lượt của mã ưu đãi này.'],
        VOUCHER_NOT_ISSUED: [409, 'VOUCHER_NOT_ISSUED', 'Mã ưu đãi này chưa được cấp cho tài khoản.'],
      };
      if (result.error) {
        const [statusCode, code, message] = errors[result.error] || [422, result.error, 'Không thể áp dụng mã ưu đãi.'];
        return next(createApiError(statusCode, code, message, result.minimumOrderAmount
          ? { minimumOrderAmount: result.minimumOrderAmount } : undefined));
      }
      return res.json({ success: true, message: 'Mã ưu đãi hợp lệ cho giỏ hàng hiện tại.', data: { preview: result } });
    } catch (error) {
      return next(error);
    }
  });
  router.post('/items', requireTrustedOrigin, validate({ body: addCartItemSchema }), (req, res, next) => (
    writeCart(req, res, next, () => model.addItem(req.auth.user.id, req.validated.body.variantId, req.validated.body.quantity))
  ));
  router.post('/merge', requireTrustedOrigin, validate({ body: mergeCartSchema }), (req, res, next) => (
    writeCart(req, res, next, () => model.merge(req.auth.user.id, req.validated.body.items))
  ));
  router.put(
    '/items/:variantId',
    requireTrustedOrigin,
    validate({ params: cartItemParamsSchema, body: updateCartItemSchema }),
    (req, res, next) => writeCart(req, res, next, () => (
      model.setItem(req.auth.user.id, req.validated.params.variantId, req.validated.body.quantity)
    )),
  );
  router.delete(
    '/items/:variantId',
    requireTrustedOrigin,
    validate({ params: cartItemParamsSchema }),
    (req, res, next) => writeCart(req, res, next, () => (
      model.removeItem(req.auth.user.id, req.validated.params.variantId)
    )),
  );
  return router;
}

const router = createCartRouter();
router.createCartRouter = createCartRouter;
module.exports = router;
