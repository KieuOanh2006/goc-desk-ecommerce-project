const express = require('express');
const { z } = require('zod');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const validate = require('../../middlewares/validate');
const { defaultService } = require('../orders/orders.service');

const querySchema = z.object({
  status: z.enum(['pending', 'succeeded', 'failed', 'cancelled']).optional(),
  q: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(250).optional(),
}).strict();

function createPaymentsAdminRouter({ service = defaultService, authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'order_support_staff'));
  router.get('/', validate({ query: querySchema }), async (req, res, next) => {
    try {
      const payments = await service.listAdminPayments({
        status: req.validated.query.status || '',
        query: req.validated.query.q || '',
        limit: req.validated.query.limit || 100,
      });
      return res.json({ success: true, data: { payments } });
    } catch (error) { return next(error); }
  });
  return router;
}

const router = createPaymentsAdminRouter();
router.createPaymentsAdminRouter = createPaymentsAdminRouter;
module.exports = router;
