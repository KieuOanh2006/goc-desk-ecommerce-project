const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createLoyaltyController } = require('./loyalty.controller');
const { redeemSchema } = require('./loyalty.schemas');

function createLoyaltyRouter({ controller = createLoyaltyController(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.get('/tiers', controller.getTiers);
  router.get('/rewards', controller.getRewards);
  router.get('/rules', controller.getRules);
  router.use(authenticate, authorizeRoles('member'));
  router.get('/me', controller.getOverview);
  router.get('/transactions', controller.getTransactions);
  router.get('/redemptions', controller.getRedemptions);
  router.get('/vouchers', controller.getMyVouchers);
  router.post('/redeem', requireTrustedOrigin, validate({ body: redeemSchema }), controller.redeem);
  return router;
}

const router = createLoyaltyRouter();
router.createLoyaltyRouter = createLoyaltyRouter;
module.exports = router;
