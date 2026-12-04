const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createSupportChatModel } = require('./support-chat.model');
const {
  conversationCreateSchema,
  conversationIdParamsSchema,
  conversationStatusSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  messageSchema,
} = require('./support-chat.schemas');

function modelError(error, next) {
  const known = {
    MEMBER_NOT_FOUND: [404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.'],
    SUPPORT_ORDER_NOT_FOUND: [404, 'SUPPORT_ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng thuộc tài khoản.'],
    SUPPORT_CONVERSATION_NOT_FOUND: [404, 'SUPPORT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc hội thoại.'],
    SUPPORT_CONVERSATION_CLOSED: [409, 'SUPPORT_CONVERSATION_CLOSED', 'Cuộc hội thoại đã đóng.'],
    SUPPORT_ASSIGNEE_INVALID: [422, 'SUPPORT_ASSIGNEE_INVALID', 'Nhân viên được giao không hợp lệ hoặc đã bị khóa.'],
  }[error.error];
  if (!known) return false;
  return next(createApiError(known[0], known[1], known[2]));
}

function createSupportMemberRouter({ model = createSupportChatModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('member'));
  router.get('/conversations', validate({ query: listConversationsQuerySchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: { conversations: await model.listMine(req.auth.user.id, req.validated.query) } }); }
    catch (error) { return next(error); }
  });
  router.post('/conversations', requireTrustedOrigin, validate({ body: conversationCreateSchema }), async (req, res, next) => {
    try {
      const conversation = await model.createConversation(req.auth.user.id, req.validated.body);
      if (conversation.error) return modelError(conversation, next);
      return res.status(conversation.replayed ? 200 : 201).json({ success: true, data: { conversation } });
    } catch (error) { return next(error); }
  });
  router.get('/conversations/:conversationId/messages', validate({ params: conversationIdParamsSchema, query: listMessagesQuerySchema }), async (req, res, next) => {
    try {
      const thread = await model.findMessages(req.validated.params.conversationId, req.auth.user.id, req.validated.query);
      if (!thread) return next(createApiError(404, 'SUPPORT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc hội thoại.'));
      return res.json({ success: true, data: thread });
    } catch (error) { return next(error); }
  });
  router.post('/conversations/:conversationId/messages', requireTrustedOrigin, validate({ params: conversationIdParamsSchema, body: messageSchema }), async (req, res, next) => {
    try {
      const result = await model.addMessage(req.validated.params.conversationId, req.auth.user.id, req.validated.body.body, {
        ownerUserId: req.auth.user.id, idempotencyKey: req.validated.body.idempotencyKey,
      });
      if (result.error) return modelError(result, next);
      return res.status(result.replayed ? 200 : 201).json({ success: true, data: { message: result } });
    } catch (error) { return next(error); }
  });
  return router;
}

function createSupportAdminRouter({ model = createSupportChatModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin', 'order_support_staff'));
  router.get('/conversations', validate({ query: listConversationsQuerySchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: { conversations: await model.listAdmin(req.validated.query) } }); }
    catch (error) { return next(error); }
  });
  router.get('/conversations/:conversationId/messages', validate({ params: conversationIdParamsSchema, query: listMessagesQuerySchema }), async (req, res, next) => {
    try {
      const thread = await model.findMessages(req.validated.params.conversationId, null, { ...req.validated.query, staff: true });
      if (!thread) return next(createApiError(404, 'SUPPORT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc hội thoại.'));
      return res.json({ success: true, data: thread });
    } catch (error) { return next(error); }
  });
  router.post('/conversations/:conversationId/messages', requireTrustedOrigin, validate({ params: conversationIdParamsSchema, body: messageSchema }), async (req, res, next) => {
    try {
      const result = await model.addMessage(req.validated.params.conversationId, req.auth.user.id, req.validated.body.body, {
        staff: true, idempotencyKey: req.validated.body.idempotencyKey,
      });
      if (result.error) return modelError(result, next);
      return res.status(result.replayed ? 200 : 201).json({ success: true, data: { message: result } });
    } catch (error) { return next(error); }
  });
  router.patch('/conversations/:conversationId', requireTrustedOrigin, validate({ params: conversationIdParamsSchema, body: conversationStatusSchema }), async (req, res, next) => {
    try {
      const result = await model.updateConversation(req.validated.params.conversationId, req.validated.body, req.auth.user.id);
      if (result.error) return modelError(result, next);
      return res.json({ success: true, data: { conversation: result } });
    } catch (error) { return next(error); }
  });
  return router;
}

module.exports = { createSupportAdminRouter, createSupportMemberRouter };
