const { createApiError } = require('../../middlewares/error-handler');
const defaultModel = require('./loyalty.model').createLoyaltyModel();
function createService({ model = defaultModel } = {}) {
  async function overview(userId) {
    const data = await model.getOverview(userId);
    if (!data) throw createApiError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.');
    return data;
  }
  async function redeem(userId, rewardId) {
    const result = await model.redeem(userId, rewardId);
    if (!result) throw createApiError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.');
    if (result.error === 'REWARD_NOT_FOUND') throw createApiError(404, 'REWARD_NOT_FOUND', 'Phần thưởng không còn khả dụng.');
    if (result.error === 'INSUFFICIENT_POINTS') throw createApiError(409, 'INSUFFICIENT_POINTS', 'Bạn chưa có đủ điểm để đổi phần thưởng này.');
    if (result.error === 'REWARD_ALREADY_REDEEMED') throw createApiError(409, 'REWARD_ALREADY_REDEEMED', 'Bạn đã đổi phần thưởng này trước đó.');
    return result;
  }
  async function fulfillRedemption(redemptionId) {
    const result = await model.fulfillRedemption(redemptionId);
    if (result?.error === 'REDEMPTION_NOT_FOUND') {
      throw createApiError(404, 'REDEMPTION_NOT_FOUND', 'Không tìm thấy yêu cầu đổi quà.');
    }
    if (result?.error === 'REDEMPTION_NOT_PENDING') {
      throw createApiError(409, 'REDEMPTION_NOT_PENDING', 'Yêu cầu đổi quà không còn chờ giao.');
    }
    return result;
  }
  async function createTier(input) {
    const result = await model.createTier(input);
    if (result?.error === 'TIER_CODE_OR_RANK_EXISTS') {
      throw createApiError(409, 'LOYALTY_TIER_CONFLICT', 'Mã hạng hoặc thứ tự ưu tiên đã được sử dụng.');
    }
    return result;
  }
  async function updateTier(tierId, patch) {
    const result = await model.updateTier(tierId, patch);
    if (result?.error === 'TIER_CODE_OR_RANK_EXISTS') {
      throw createApiError(409, 'LOYALTY_TIER_CONFLICT', 'Thứ tự ưu tiên đã được sử dụng.');
    }
    if (!result) throw createApiError(404, 'LOYALTY_TIER_NOT_FOUND', 'Không tìm thấy hạng thành viên.');
    return result;
  }
  return {
    createTier,
    fulfillRedemption,
    overview,
    redeem,
    listAdminRedemptions: (status) => model.listAdminRedemptions(status),
    listMyVouchers: (userId) => model.listMyVouchers(userId),
    listAdminTiers: () => model.listAdminTiers(),
    listRedemptions: (id) => model.listRedemptions(id),
    listRewards: () => model.listRewards(),
    listRules: () => model.listRules(),
    listTiers: () => model.listTiers(),
    listTransactions: (id) => model.listTransactions(id),
    listAdminRules: () => model.listRules({ includeInactive: true }),
    updateRule: (code, parameters, isActive) => model.updateRule(code, parameters, isActive),
    updateTier,
  };
}
module.exports = { createService };
