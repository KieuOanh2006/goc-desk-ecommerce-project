const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createOrdersController } = require('./orders.controller');
const { orderIdParamsSchema, orderStatusSchema } = require('./orders.schemas');

function createOrdersAdminRouter({ controller = createOrdersController(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'order_support_staff'));
  router.get('/', controller.listAdmin);
  router.patch(
    '/:orderId/status',
    requireTrustedOrigin,
    validate({ params: orderIdParamsSchema, body: orderStatusSchema }),
    controller.updateStatus,
  );
  return router;
}

const router = createOrdersAdminRouter();
router.createOrdersAdminRouter = createOrdersAdminRouter;
module.exports = router;
