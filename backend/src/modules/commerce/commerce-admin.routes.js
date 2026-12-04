const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createCommerceModel } = require('./commerce.model');
const {
  idParamsSchema,
  rewardCreateSchema,
  rewardUpdateSchema,
  shippingRateCreateSchema,
  shippingRateUpdateSchema,
  voucherCreateSchema,
  voucherUpdateSchema,
} = require('./commerce.schemas');

function createCommerceAdminRouter({ model = createCommerceModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin'));

  router.get('/shipping-rates', async (req, res, next) => {
    try {
      return res.json({ success: true, data: { shippingRates: await model.listShippingRates(false) } });
    } catch (error) { return next(error); }
  });
  router.post('/shipping-rates', requireTrustedOrigin, validate({ body: shippingRateCreateSchema }), async (req, res, next) => {
    try {
      const rate = await model.createShippingRate(req.validated.body);
      if (rate.error === 'INVALID_VALIDITY_RANGE') return next(createApiError(422, 'INVALID_VALIDITY_RANGE', 'Ngày bắt đầu phải trước ngày kết thúc.'));
      return res.status(201).json({ success: true, data: { shippingRate: rate } });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return next(createApiError(409, 'SHIPPING_REGION_EXISTS', 'Mã khu vực giao hàng đã tồn tại.'));
      return next(error);
    }
  });
  router.patch('/shipping-rates/:id', requireTrustedOrigin, validate({
    params: idParamsSchema, body: shippingRateUpdateSchema,
  }), async (req, res, next) => {
    try {
      const rate = await model.updateShippingRate(req.validated.params.id, req.validated.body);
      if (rate?.error === 'INVALID_VALIDITY_RANGE') return next(createApiError(422, 'INVALID_VALIDITY_RANGE', 'Ngày bắt đầu phải trước ngày kết thúc.'));
      if (!rate) return next(createApiError(404, 'SHIPPING_RATE_NOT_FOUND', 'Không tìm thấy khu vực giao hàng.'));
      return res.json({ success: true, data: { shippingRate: rate } });
    } catch (error) { return next(error); }
  });

  router.get('/vouchers', async (req, res, next) => {
    try {
      return res.json({ success: true, data: { vouchers: await model.listVouchers() } });
    } catch (error) { return next(error); }
  });
  router.post('/vouchers', requireTrustedOrigin, validate({ body: voucherCreateSchema }), async (req, res, next) => {
    try {
      const voucher = await model.createVoucher(req.validated.body);
      if (voucher.error === 'INVALID_VALIDITY_RANGE') return next(createApiError(422, 'INVALID_VALIDITY_RANGE', 'Ngày bắt đầu phải trước ngày kết thúc.'));
      if (voucher.error === 'VOUCHER_CODE_EXISTS') return next(createApiError(409, 'VOUCHER_CODE_EXISTS', 'Mã ưu đãi đã tồn tại.'));
      return res.status(201).json({ success: true, data: { voucher } });
    } catch (error) { return next(error); }
  });
  router.patch('/vouchers/:id', requireTrustedOrigin, validate({
    params: idParamsSchema, body: voucherUpdateSchema,
  }), async (req, res, next) => {
    try {
      const voucher = await model.updateVoucher(req.validated.params.id, req.validated.body);
      if (voucher?.error === 'INVALID_VALIDITY_RANGE') return next(createApiError(422, 'INVALID_VALIDITY_RANGE', 'Ngày bắt đầu phải trước ngày kết thúc.'));
      if (voucher?.error === 'VOUCHER_PERCENT_INVALID') return next(createApiError(422, 'VOUCHER_PERCENT_INVALID', 'Phần trăm giảm tối đa là 100%.'));
      if (!voucher) return next(createApiError(404, 'VOUCHER_NOT_FOUND', 'Không tìm thấy mã ưu đãi.'));
      return res.json({ success: true, data: { voucher } });
    } catch (error) { return next(error); }
  });

  router.get('/rewards', async (req, res, next) => {
    try {
      return res.json({ success: true, data: { rewards: await model.listRewards() } });
    } catch (error) { return next(error); }
  });
  router.post('/rewards', requireTrustedOrigin, validate({ body: rewardCreateSchema }), async (req, res, next) => {
    try {
      const reward = await model.createReward(req.validated.body);
      if (reward.error === 'VOUCHER_NOT_FOUND') return next(createApiError(404, 'VOUCHER_NOT_FOUND', 'Không tìm thấy voucher đang hoạt động.'));
      return res.status(201).json({ success: true, data: { reward } });
    } catch (error) { return next(error); }
  });
  router.patch('/rewards/:id', requireTrustedOrigin, validate({
    params: idParamsSchema, body: rewardUpdateSchema,
  }), async (req, res, next) => {
    try {
      const reward = await model.updateReward(req.validated.params.id, req.validated.body);
      if (!reward) return next(createApiError(404, 'REWARD_NOT_FOUND', 'Không tìm thấy phần thưởng.'));
      return res.json({ success: true, data: { reward } });
    } catch (error) { return next(error); }
  });

  return router;
}

const router = createCommerceAdminRouter();
router.createCommerceAdminRouter = createCommerceAdminRouter;
module.exports = router;
