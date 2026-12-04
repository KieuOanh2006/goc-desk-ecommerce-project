const { defaultService } = require('./orders.service');

function createOrdersController(service = defaultService) {
  function handler(callback, dataKey) {
    return async (req, res, next) => {
      try {
        const data = await callback(req);
        return res.json({ success: true, message: 'Thành công.', data: { [dataKey]: data } });
      } catch (error) {
        return next(error);
      }
    };
  }

  return {
    quote: handler((req) => service.quote(req.auth.user.id, req.validated.body), 'quote'),
    create: handler((req) => service.createOrder(req.auth.user.id, req.validated.body, { ipAddress: req.ip }), 'order'),
    listMine: handler((req) => service.listMine(req.auth.user.id), 'orders'),
    getMine: handler((req) => service.getMine(req.auth.user.id, req.validated.params.orderId), 'order'),
    getPaymentStatus: handler((req) => service.getPaymentStatus(
      req.auth.user.id, req.validated.params.orderId, req.ip,
    ), 'payment'),
    reconcilePayment: handler((req) => service.reconcileMemberPayment(
      req.auth.user.id, req.validated.params.orderId, req.ip,
    ), 'payment'),
    cancelMine: handler((req) => service.cancelMine(req.auth.user.id, req.validated.params.orderId), 'order'),
    listAdmin: handler(() => service.listAdmin(), 'orders'),
    updateStatus: handler((req) => service.updateStatus(
      req.validated.params.orderId,
      req.validated.body.status,
      req.auth.user.id,
      req.validated.body.note,
    ), 'order'),
  };
}

module.exports = { ...createOrdersController(), createOrdersController };
