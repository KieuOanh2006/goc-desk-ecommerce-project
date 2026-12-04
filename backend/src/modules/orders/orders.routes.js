const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createOrdersController } = require('./orders.controller');
const { createOrderSchema, orderIdParamsSchema, orderQuoteSchema } = require('./orders.schemas');

function createOrdersRouter({ controller = createOrdersController(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('member'));
  router.get('/', controller.listMine);
  router.post('/quote', requireTrustedOrigin, validate({ body: orderQuoteSchema }), controller.quote);
  router.post('/', requireTrustedOrigin, validate({ body: createOrderSchema }), controller.create);
  router.get('/:orderId', validate({ params: orderIdParamsSchema }), controller.getMine);
  router.get('/:orderId/payment', validate({ params: orderIdParamsSchema }), controller.getPaymentStatus);
  router.post(
    '/:orderId/payment/reconcile', requireTrustedOrigin,
    validate({ params: orderIdParamsSchema }), controller.reconcilePayment,
  );
  router.post('/:orderId/cancel', requireTrustedOrigin, validate({ params: orderIdParamsSchema }), controller.cancelMine);
  return router;
}

const router = createOrdersRouter();
router.createOrdersRouter = createOrdersRouter;
module.exports = router;
