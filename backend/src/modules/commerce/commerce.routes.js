const express = require('express');
const { createCommerceModel } = require('./commerce.model');

function createCommerceRouter({ model = createCommerceModel() } = {}) {
  const router = express.Router();
  router.get('/shipping-rates', async (req, res, next) => {
    try {
      const shippingRates = await model.listShippingRates(true);
      return res.json({ success: true, data: { shippingRates } });
    } catch (error) {
      return next(error);
    }
  });
  router.get('/vouchers', async (req, res, next) => {
    try {
      const vouchers = await model.listPublicVouchers();
      return res.json({ success: true, message: 'Thành công.', data: { vouchers } });
    } catch (error) {
      return next(error);
    }
  });
  return router;
}

const router = createCommerceRouter();
router.createCommerceRouter = createCommerceRouter;
module.exports = router;
