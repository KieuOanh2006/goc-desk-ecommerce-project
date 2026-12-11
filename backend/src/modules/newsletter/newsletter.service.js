const { createHash, randomBytes } = require('node:crypto');
const { createApiError } = require('../../middlewares/error-handler');
const { createNewsletterModel } = require('./newsletter.model');
const emailService = require('../auth/email.service');
const MAX_SYNCHRONOUS_CAMPAIGN_RECIPIENTS = 50;

function createNewsletterService({ model = createNewsletterModel(), mailer = emailService, logger = console } = {}) {
  function token() { return randomBytes(32).toString('hex'); }
  function tokenHash(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
  function deliveryError(error) {
    logger.error('[newsletter-email]', { code: error?.code || 'DELIVERY_FAILED' });
    return createApiError(503, 'NEWSLETTER_EMAIL_UNAVAILABLE', 'Chưa thể gửi email lúc này. Vui lòng thử lại sau.');
  }

  async function subscribe(email) {
    const rawToken = token();
    const result = await model.subscribe(email, tokenHash(rawToken));
    if (result.shouldSend) {
      try { await mailer.sendNewsletterConfirmationEmail({ email, token: rawToken }); }
      catch (error) { throw deliveryError(error); }
    }
    return {
      status: result.status,
      alreadySubscribed: Boolean(result.alreadySubscribed),
      throttled: Boolean(result.throttled),
    };
  }

  async function confirm(rawToken) {
    return { confirmed: await model.confirm(tokenHash(rawToken)) };
  }

  async function unsubscribe(rawToken) {
    return { unsubscribed: await model.unsubscribe(tokenHash(rawToken)) };
  }

  async function sendTest(campaignId, email) {
    const campaign = await model.getCampaign(campaignId);
    if (!campaign) throw createApiError(404, 'NEWSLETTER_CAMPAIGN_NOT_FOUND', 'Không tìm thấy bản tin.');
    if (campaign.status !== 'draft') throw createApiError(409, 'NEWSLETTER_CAMPAIGN_NOT_DRAFT', 'Chỉ có thể gửi thử bản nháp.');
    try { await mailer.sendNewsletterTestEmail({ email, subject: campaign.subject, body: campaign.body }); }
    catch (error) { throw deliveryError(error); }
    return { sent: true };
  }

  async function sendCampaign(campaignId) {
    try { mailer.assertConfigured(); } catch (error) { throw deliveryError(error); }
    const started = await model.beginCampaign(campaignId, { maxRecipients: MAX_SYNCHRONOUS_CAMPAIGN_RECIPIENTS });
    if (started.error === 'CAMPAIGN_NOT_FOUND') {
      throw createApiError(404, 'NEWSLETTER_CAMPAIGN_NOT_FOUND', 'Không tìm thấy bản tin.');
    }
    if (started.error === 'CAMPAIGN_NOT_DRAFT') {
      throw createApiError(409, 'NEWSLETTER_CAMPAIGN_NOT_DRAFT', 'Bản tin này đã bắt đầu gửi hoặc đã kết thúc.');
    }
    if (started.error === 'NO_SUBSCRIBED_RECIPIENTS') {
      throw createApiError(409, 'NEWSLETTER_NO_RECIPIENTS', 'Chưa có người nhận nào xác nhận đăng ký.');
    }
    if (started.error === 'CAMPAIGN_REQUIRES_QUEUE') {
      throw createApiError(409, 'NEWSLETTER_CAMPAIGN_REQUIRES_QUEUE', 'Danh sách đã vượt giới hạn gửi thủ công; cần cấu hình hàng đợi email trước khi gửi.');
    }

    for (const subscriber of started.subscribers) {
      const rawUnsubscribeToken = token();
      const prepared = await model.prepareRecipient(
        campaignId, subscriber.id, subscriber.email, tokenHash(rawUnsubscribeToken),
      );
      if (!prepared) continue;
      try {
        await mailer.sendNewsletterCampaignEmail({
          email: subscriber.email,
          subject: started.campaign.subject,
          body: started.campaign.body,
          unsubscribeToken: rawUnsubscribeToken,
        });
        await model.markRecipient(campaignId, subscriber.email, 'sent');
      } catch (error) {
        logger.error('[newsletter-campaign-delivery]', { code: error?.code || 'DELIVERY_FAILED' });
        // SMTP/Gmail can accept a message before the connection fails. Never retry automatically.
        await model.markRecipient(campaignId, subscriber.email, 'uncertain', String(error?.code || 'DELIVERY_AMBIGUOUS').slice(0, 60));
      }
    }
    return model.completeCampaign(campaignId);
  }

  async function createCampaign(input, actorUserId) {
    const id = await model.createCampaign(input, actorUserId);
    return model.getCampaign(id);
  }

  async function getCampaign(campaignId) {
    const campaign = await model.getCampaign(campaignId);
    if (!campaign) throw createApiError(404, 'NEWSLETTER_CAMPAIGN_NOT_FOUND', 'Không tìm thấy bản tin.');
    return campaign;
  }

  async function updateDraft(campaignId, input) {
    const result = await model.updateDraft(campaignId, input);
    if (result.error === 'CAMPAIGN_NOT_FOUND') throw createApiError(404, 'NEWSLETTER_CAMPAIGN_NOT_FOUND', 'Không tìm thấy bản tin.');
    if (result.error === 'CAMPAIGN_NOT_DRAFT') throw createApiError(409, 'NEWSLETTER_CAMPAIGN_NOT_DRAFT', 'Chỉ có thể sửa bản nháp chưa gửi.');
    return model.getCampaign(campaignId);
  }

  return {
    confirm, createCampaign, getCampaign, getSummary: () => model.getSummary(),
    listCampaigns: () => model.listCampaigns(), listSubscriptions: (query) => model.listSubscriptions(query),
    sendCampaign, sendTest, subscribe, unsubscribe, updateDraft,
  };
}

module.exports = { createNewsletterService };
