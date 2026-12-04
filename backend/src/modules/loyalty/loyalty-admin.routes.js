const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createLoyaltyController } = require('./loyalty.controller');
const {
  fulfillmentSchema,
  loyaltyRuleBodySchemas,
  loyaltyRuleParamsRouteSchema,
  redemptionIdParamsSchema,
  redemptionStatusQuerySchema,
  tierCreateSchema,
  tierIdParamsSchema,
  tierUpdateSchema,
} = require('./loyalty.schemas');

function createLoyaltyAdminRouter({ controller = createLoyaltyController(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate);
  router.get('/rules', authorizeRoles('admin'), controller.getAdminRules);
  router.put(
    '/rules/:code',
    authorizeRoles('admin'),
    requireTrustedOrigin,
    validate({ params: loyaltyRuleParamsRouteSchema }),
    (req, res, next) => validate({ body: loyaltyRuleBodySchemas[req.params.code] })(req, res, next),
    controller.updateRule,
  );
  router.get('/tiers', authorizeRoles('admin'), controller.getAdminTiers);
  router.post(
    '/tiers',
    authorizeRoles('admin'),
    requireTrustedOrigin,
    validate({ body: tierCreateSchema }),
    controller.createTier,
  );
  router.patch(
    '/tiers/:id',
    authorizeRoles('admin'),
    requireTrustedOrigin,
    validate({ params: tierIdParamsSchema, body: tierUpdateSchema }),
    controller.updateTier,
  );
  router.get(
    '/redemptions',
    authorizeRoles('admin', 'order_support_staff'),
    validate({ query: redemptionStatusQuerySchema }),
    controller.getAdminRedemptions,
  );
  router.patch(
    '/redemptions/:id/fulfillment',
    authorizeRoles('admin', 'order_support_staff'),
    requireTrustedOrigin,
    validate({ params: redemptionIdParamsSchema, body: fulfillmentSchema }),
    controller.fulfillRedemption,
  );
  return router;
}

const router = createLoyaltyAdminRouter();
router.createLoyaltyAdminRouter = createLoyaltyAdminRouter;
module.exports = router;
