const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createSupportRequestsModel } = require('./support-requests.model');
const {
  createSupportRequestSchema,
  listSupportRequestsQuerySchema,
  supportRequestIdParamsSchema,
  updateSupportRequestSchema,
} = require('./support-requests.schemas');

function createPublicSupportRequestsRouter({ model = createSupportRequestsModel() } = {}) {
  const router = express.Router();
  router.post('/', requireTrustedOrigin, validate({ body: createSupportRequestSchema }), async (req, res, next) => {
    try {
      const result = await model.create(req.validated.body);
      if (result.error === 'IDEMPOTENCY_KEY_REUSED') {
        return next(createApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'Mã gửi yêu cầu đã được dùng cho nội dung khác. Hãy gửi lại yêu cầu.'));
      }
      return res.status(result.replayed ? 200 : 201).json({ success: true, data: { request: result } });
    } catch (error) { return next(error); }
  });
  return router;
}

function createAdminSupportRequestsRouter({ model = createSupportRequestsModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'order_support_staff'));
  router.get('/', validate({ query: listSupportRequestsQuerySchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: await model.listAdmin(req.validated.query) }); }
    catch (error) { return next(error); }
  });
  router.patch('/:requestId', requireTrustedOrigin, validate({ params: supportRequestIdParamsSchema, body: updateSupportRequestSchema }), async (req, res, next) => {
    try {
      const result = await model.updateAdmin(req.validated.params.requestId, req.auth.user.id, req.validated.body);
      if (!result) return next(createApiError(404, 'SUPPORT_REQUEST_NOT_FOUND', 'Không tìm thấy yêu cầu hỗ trợ.'));
      if (result.error === 'SUPPORT_ASSIGNEE_INVALID') {
        return next(createApiError(422, 'SUPPORT_ASSIGNEE_INVALID', 'Nhân viên được giao không hợp lệ hoặc đã bị khóa.'));
      }
      return res.json({ success: true, data: { request: result } });
    } catch (error) { return next(error); }
  });
  return router;
}

module.exports = { createAdminSupportRequestsRouter, createPublicSupportRequestsRouter };
