const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { guestChatStore } = require('./guest-chat.store');
const {
  adminSessionsQuerySchema,
  createSessionSchema,
  guestMessageSchema,
  sessionParamsSchema,
  sessionStatusSchema,
} = require('./guest-chat.schemas');

function sendStoreError(error, next) {
  const known = {
    GUEST_CHAT_CAPACITY: [503, 'GUEST_CHAT_CAPACITY', 'Hệ thống đang bận. Vui lòng thử lại sau ít phút.'],
    GUEST_CHAT_MESSAGE_LIMIT: [429, 'GUEST_CHAT_MESSAGE_LIMIT', 'Cuộc hội thoại đã đạt giới hạn tin nhắn.'],
    GUEST_CHAT_RATE_LIMITED: [429, 'GUEST_CHAT_RATE_LIMITED', 'Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau.'],
    SUPPORT_CONVERSATION_CLOSED: [409, 'SUPPORT_CONVERSATION_CLOSED', 'Cuộc hội thoại đã đóng.'],
  }[error?.error];
  if (!known) return false;
  return next(createApiError(...known));
}

function setPrivateCacheHeaders(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  next();
}

function createGuestSupportRouter({ store = guestChatStore } = {}) {
  const router = express.Router();
  router.use(setPrivateCacheHeaders);
  router.post('/sessions', requireTrustedOrigin, validate({ body: createSessionSchema }), (req, res, next) => {
    const result = store.create({ ...req.validated.body, ip: req.ip || req.socket.remoteAddress || 'unknown' });
    if (result.error) return sendStoreError(result, next);
    return res.status(result.replayed ? 200 : 201).json({ success: true, data: result });
  });
  router.get('/sessions/:sessionId', validate({ params: sessionParamsSchema }), (req, res, next) => {
    const result = store.get(req.validated.params.sessionId, req.get('x-chat-token'));
    if (!result) return next(createApiError(404, 'GUEST_CHAT_NOT_FOUND', 'Cuộc hội thoại không tồn tại hoặc đã hết hạn.'));
    return res.json({ success: true, data: result });
  });
  router.post('/sessions/:sessionId/heartbeat', requireTrustedOrigin, validate({ params: sessionParamsSchema }), (req, res, next) => {
    const result = store.heartbeat(req.validated.params.sessionId, req.get('x-chat-token'));
    if (!result) return next(createApiError(404, 'GUEST_CHAT_NOT_FOUND', 'Cuộc hội thoại không tồn tại hoặc đã hết hạn.'));
    return res.json({ success: true, data: { conversation: result } });
  });
  router.post('/sessions/:sessionId/messages', requireTrustedOrigin, validate({ params: sessionParamsSchema, body: guestMessageSchema }), (req, res, next) => {
    const { body, idempotencyKey } = req.validated.body;
    const result = store.addGuestMessage(req.validated.params.sessionId, req.get('x-chat-token'), body, idempotencyKey);
    if (!result) return next(createApiError(404, 'GUEST_CHAT_NOT_FOUND', 'Cuộc hội thoại không tồn tại hoặc đã hết hạn.'));
    if (result.error) return sendStoreError(result, next);
    return res.status(result.replayed ? 200 : 201).json({ success: true, data: { message: result } });
  });
  return router;
}

function createGuestSupportAdminRouter({ store = guestChatStore, authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(setPrivateCacheHeaders, authenticate, authorizeRoles('admin', 'order_support_staff'));
  router.get('/sessions', validate({ query: adminSessionsQuerySchema }), (req, res) => {
    return res.json({ success: true, data: { conversations: store.listAdmin(req.validated.query) } });
  });
  router.get('/sessions/:sessionId', validate({ params: sessionParamsSchema }), (req, res, next) => {
    const result = store.getAdmin(req.validated.params.sessionId);
    if (!result) return next(createApiError(404, 'GUEST_CHAT_NOT_FOUND', 'Cuộc hội thoại không tồn tại hoặc đã hết hạn.'));
    return res.json({ success: true, data: result });
  });
  router.post('/sessions/:sessionId/messages', requireTrustedOrigin, validate({ params: sessionParamsSchema, body: guestMessageSchema }), (req, res, next) => {
    const result = store.addStaffMessage(
      req.validated.params.sessionId,
      req.auth.user.fullName || req.auth.user.email || (req.auth.user.role === 'admin' ? 'Admin' : 'Nhân viên hỗ trợ'),
      req.validated.body.body,
      req.validated.body.idempotencyKey,
    );
    if (!result) return next(createApiError(404, 'GUEST_CHAT_NOT_FOUND', 'Cuộc hội thoại không tồn tại hoặc đã hết hạn.'));
    if (result.error) return sendStoreError(result, next);
    return res.status(result.replayed ? 200 : 201).json({ success: true, data: { message: result } });
  });
  router.patch('/sessions/:sessionId', requireTrustedOrigin, validate({ params: sessionParamsSchema, body: sessionStatusSchema }), (req, res, next) => {
    const result = store.updateStatus(req.validated.params.sessionId, req.validated.body.status);
    if (!result) return next(createApiError(404, 'GUEST_CHAT_NOT_FOUND', 'Cuộc hội thoại không tồn tại hoặc đã hết hạn.'));
    return res.json({ success: true, data: { conversation: result } });
  });
  return router;
}

module.exports = { createGuestSupportAdminRouter, createGuestSupportRouter };
