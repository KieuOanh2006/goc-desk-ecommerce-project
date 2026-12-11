const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createWarrantyModel } = require('./warranty.model');
const { createWarrantyRateLimiter } = require('./warranty-rate-limit');
const { assignSerialsSchema, orderIdParamsSchema, warrantyLookupSchema } = require('./warranty.schemas');

function createWarrantyPublicRouter({ model = createWarrantyModel(), limitLookup = createWarrantyRateLimiter() } = {}) {
  const router = express.Router();
  router.post('/lookup', requireTrustedOrigin, limitLookup, validate({ body: warrantyLookupSchema }), async (req, res, next) => {
    try {
      const warranty = await model.lookup(req.validated.body.serialNumber);
      return res.json({ success: true, data: { warranty } });
    } catch (error) { return next(error); }
  });
  return router;
}

function createWarrantyAdminRouter({ model = createWarrantyModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  const authorizeSerials = authorizeRoles('admin', 'order_support_staff');
  router.get('/orders/:orderId/serials', authenticate, authorizeSerials, validate({ params: orderIdParamsSchema }), async (req, res, next) => {
    try {
      const rows = await model.listOrderSerials(req.validated.params.orderId);
      return res.json({ success: true, data: { items: rows } });
    } catch (error) { return next(error); }
  });
  router.put('/orders/:orderId/serials', authenticate, authorizeSerials, requireTrustedOrigin,
    validate({ params: orderIdParamsSchema, body: assignSerialsSchema }), async (req, res, next) => {
      try {
        const result = await model.assignOrderSerials(
          req.validated.params.orderId, req.auth.user.id, req.validated.body.assignments,
        );
        const errors = {
          ORDER_NOT_FOUND: [404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.'],
          ORDER_NOT_PREPARING: [409, 'ORDER_NOT_PREPARING', 'Chỉ có thể gán Serial/IMEI khi đơn đang được chuẩn bị.'],
          ORDER_ITEMS_MISMATCH: [422, 'ORDER_ITEMS_MISMATCH', 'Danh sách dòng sản phẩm không khớp với đơn hàng.'],
          SERIAL_COUNT_MISMATCH: [422, 'SERIAL_COUNT_MISMATCH', 'Mỗi sản phẩm cần đúng một Serial/IMEI cho từng đơn vị.'],
          SERIAL_ALREADY_ASSIGNED: [409, 'SERIAL_ALREADY_ASSIGNED', 'Một trong các Serial/IMEI đã được gán cho đơn khác.'],
        };
        if (result.error && errors[result.error]) return next(createApiError(...errors[result.error]));
        return res.json({ success: true, data: { assignment: result } });
      } catch (error) { return next(error); }
    });
  return router;
}

module.exports = { createWarrantyAdminRouter, createWarrantyPublicRouter };
