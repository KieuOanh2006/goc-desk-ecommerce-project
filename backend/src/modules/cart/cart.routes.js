const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createCartModel } = require('./cart.model');
const {
  addCartItemSchema,
  cartItemParamsSchema,
  mergeCartSchema,
  updateCartItemSchema,
} = require('./cart.schemas');

function createCartRouter({ model = createCartModel(), authenticate = requireAuthSession } = {}) {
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
