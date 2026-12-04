const express = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const { createRecommendationsModel } = require('./recommendations.model');

const querySchema = z.object({
  productSlug: z.string().trim().min(1).max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
}).strict();

function createGuestRecommendationsRouter({ model = createRecommendationsModel() } = {}) {
  const router = express.Router();
  router.get('/', validate({ query: querySchema }), async (req, res, next) => {
    try {
      const products = await model.list({ ...req.validated.query, userId: null });
      return res.json({ success: true, data: { products, personalized: false } });
    } catch (error) { return next(error); }
  });
  return router;
}

function createMemberRecommendationsRouter({ model = createRecommendationsModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('member'));
  router.get('/', validate({ query: querySchema }), async (req, res, next) => {
    try {
      const products = await model.list({ ...req.validated.query, userId: req.auth.user.id });
      return res.json({ success: true, data: { products, personalized: products.length > 0 } });
    } catch (error) { return next(error); }
  });
  return router;
}

module.exports = { createGuestRecommendationsRouter, createMemberRecommendationsRouter };
