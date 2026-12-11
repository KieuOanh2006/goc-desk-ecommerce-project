const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createNewsletterService } = require('./newsletter.service');
const { createNewsletterRateLimiter } = require('./newsletter-rate-limit');
const {
  campaignIdParamsSchema, campaignSchema, subscriptionListSchema, subscribeSchema,
  testCampaignSchema, tokenActionSchema,
} = require('./newsletter.schemas');

function createNewsletterPublicRouter({ service = createNewsletterService(), limitSubscribe = createNewsletterRateLimiter() } = {}) {
  const router = express.Router();
  router.post('/subscribe', requireTrustedOrigin, limitSubscribe, validate({ body: subscribeSchema }), async (req, res, next) => {
    try {
      const result = await service.subscribe(req.validated.body.email);
      return res.status(202).json({ success: true, data: result });
    } catch (error) { return next(error); }
  });
  router.post('/confirm', requireTrustedOrigin, validate({ body: tokenActionSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await service.confirm(req.validated.body.token) }); }
    catch (error) { return next(error); }
  });
  router.post('/unsubscribe', requireTrustedOrigin, validate({ body: tokenActionSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await service.unsubscribe(req.validated.body.token) }); }
    catch (error) { return next(error); }
  });
  return router;
}

function createNewsletterAdminRouter({ service = createNewsletterService(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'product_content_staff'));
  router.get('/summary', async (req, res, next) => {
    try { return res.json({ success: true, data: { counts: await service.getSummary() } }); }
    catch (error) { return next(error); }
  });
  router.get('/subscriptions', validate({ query: subscriptionListSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await service.listSubscriptions(req.validated.query) }); }
    catch (error) { return next(error); }
  });
  router.get('/campaigns', async (req, res, next) => {
    try { return res.json({ success: true, data: { items: await service.listCampaigns() } }); }
    catch (error) { return next(error); }
  });
  router.get('/campaigns/:campaignId', validate({ params: campaignIdParamsSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: { campaign: await service.getCampaign(req.validated.params.campaignId) } }); }
    catch (error) { return next(error); }
  });
  router.post('/campaigns', requireTrustedOrigin, validate({ body: campaignSchema }), async (req, res, next) => {
    try {
      const campaign = await service.createCampaign(req.validated.body, req.auth.user.id);
      return res.status(201).json({ success: true, data: { campaign } });
    } catch (error) { return next(error); }
  });
  router.patch('/campaigns/:campaignId', requireTrustedOrigin,
    validate({ params: campaignIdParamsSchema, body: campaignSchema }), async (req, res, next) => {
      try {
        const campaign = await service.updateDraft(req.validated.params.campaignId, req.validated.body);
        return res.json({ success: true, data: { campaign } });
      } catch (error) { return next(error); }
    });
  router.post('/campaigns/:campaignId/test', requireTrustedOrigin,
    validate({ params: campaignIdParamsSchema, body: testCampaignSchema }), async (req, res, next) => {
      try {
        const result = await service.sendTest(req.validated.params.campaignId, req.validated.body.email);
        return res.json({ success: true, data: result });
      } catch (error) { return next(error); }
    });
  router.post('/campaigns/:campaignId/send', requireTrustedOrigin,
    validate({ params: campaignIdParamsSchema }), async (req, res, next) => {
      try {
        const result = await service.sendCampaign(req.validated.params.campaignId);
        return res.json({ success: true, data: { campaign: result } });
      } catch (error) {
        if (error.statusCode) return next(error);
        return next(createApiError(503, 'NEWSLETTER_SEND_INCOMPLETE', 'Gửi bản tin chưa hoàn tất. Hãy tải lại trạng thái trước khi thử thao tác tiếp.'));
      }
    });
  return router;
}

module.exports = { createNewsletterAdminRouter, createNewsletterPublicRouter };
