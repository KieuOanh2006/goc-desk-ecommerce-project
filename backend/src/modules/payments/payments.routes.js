const express = require('express');
const { defaultService } = require('../orders/orders.service');

function createPaymentsRouter({ service = defaultService } = {}) {
  const router = express.Router();
  router.get('/methods', (req, res) => res.json({ success: true, data: service.paymentMethods() }));
  router.get('/vnpay/ipn', async (req, res) => {
    const result = await service.handleVnpayIpn(req.query);
    return res.json(result);
  });
  router.get('/vnpay/return', async (req, res, next) => {
    try { return res.redirect(303, await service.handleVnpayReturn(req.query)); }
    catch (error) { return next(error); }
  });
  return router;
}

const router = createPaymentsRouter();
router.createPaymentsRouter = createPaymentsRouter;
module.exports = router;
