const express = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const { createApiError } = require('../../middlewares/error-handler');
const { createCustomerAdminModel } = require('./customer-admin.model');

const listQuerySchema = z.object({
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
const customerParamsSchema = z.object({ userId: z.string().regex(/^[1-9][0-9]{0,19}$/) }).strict();

function createCustomerAdminRouter({ model = createCustomerAdminModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'order_support_staff'));
  router.get('/', validate({ query: listQuerySchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await model.list(req.validated.query) }); }
    catch (error) { return next(error); }
  });
  router.get('/:userId', validate({ params: customerParamsSchema }), async (req, res, next) => {
    try {
      const customer = await model.get(req.validated.params.userId);
      if (!customer) return next(createApiError(404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.'));
      return res.json({ success: true, data: { customer } });
    } catch (error) { return next(error); }
  });
  return router;
}

module.exports = { createCustomerAdminRouter, customerParamsSchema, listQuerySchema };
