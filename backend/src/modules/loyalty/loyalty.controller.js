const defaultService = require('./loyalty.service').createService();
const { createApiError } = require('../../middlewares/error-handler');

function createLoyaltyController(service = defaultService) {
  function handler(key, dataKey = key, statusCode = 200) {
    return async (req, res, next) => {
      try {
        let data;
        switch (key) {
          case 'overview':
            data = await service.overview(req.auth.user.id);
            break;
          case 'redeem':
            data = await service.redeem(req.auth.user.id, req.validated.body.rewardId);
            break;
          case 'createTier':
            data = await service.createTier(req.validated.body);
            break;
          case 'updateTier':
            data = await service.updateTier(req.validated.params.id, req.validated.body);
            break;
          case 'listAdminTiers':
            data = await service.listAdminTiers();
            break;
          case 'fulfillRedemption':
            data = await service.fulfillRedemption(req.validated.params.id);
            break;
          case 'listAdminRedemptions':
            data = await service.listAdminRedemptions(req.validated.query.status);
            break;
          case 'updateRule':
            data = await service.updateRule(req.validated.params.code, req.validated.body.parameters, req.validated.body.isActive);
            break;
          case 'listAdminRules':
            data = await service.listAdminRules();
            break;
          case 'listTransactions':
          case 'listRedemptions':
          case 'listMyVouchers':
            data = await service[key](req.auth.user.id);
            break;
          default:
            data = await service[key]();
        }
        if (key === 'updateRule' && !data) {
          return next(createApiError(404, 'LOYALTY_RULE_NOT_FOUND', 'Không tìm thấy cấu hình Loyalty.'));
        }
        return res.status(statusCode).json({ success: true, message: 'Thành công.', data: { [dataKey]: data } });
      } catch (error) {
        return next(error);
      }
    };
  }

  return {
    getOverview: handler('overview'),
    getAdminTiers: handler('listAdminTiers', 'tiers'),
    getAdminRedemptions: handler('listAdminRedemptions', 'redemptions'),
    getTransactions: handler('listTransactions', 'transactions'),
    getRedemptions: handler('listRedemptions', 'redemptions'),
    getMyVouchers: handler('listMyVouchers', 'vouchers'),
    getTiers: handler('listTiers', 'tiers'),
    getRewards: handler('listRewards', 'rewards'),
    getRules: handler('listRules', 'rules'),
    getAdminRules: handler('listAdminRules', 'rules'),
    updateRule: handler('updateRule', 'rule'),
    fulfillRedemption: handler('fulfillRedemption', 'redemption'),
    createTier: handler('createTier', 'tier', 201),
    updateTier: handler('updateTier', 'tier'),
    redeem: handler('redeem', 'redemption'),
  };
}

module.exports = { ...createLoyaltyController(), createLoyaltyController };
