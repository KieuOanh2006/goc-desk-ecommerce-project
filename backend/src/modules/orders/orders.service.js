const { createApiError } = require('../../middlewares/error-handler');
const { createOrdersModel } = require('./orders.model');
const { moneyToMinor } = require('./money');
const emailService = require('../auth/email.service');
const vnpay = require('../payments/vnpay.gateway');

const defaultModel = createOrdersModel();
const EMAIL_RETRY_INTERVAL_MS = 60_000;
const PAYMENT_RECONCILE_INTERVAL_MS = 30_000;
let emailRetryWorker;
let paymentReconcileWorker;

const ERROR_MAP = {
  MEMBER_NOT_FOUND: [404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.'],
  CART_EMPTY: [409, 'CART_EMPTY', 'Giỏ hàng chưa có sản phẩm.'],
  CART_ITEM_UNAVAILABLE: [409, 'CART_ITEM_UNAVAILABLE', 'Một sản phẩm trong giỏ không còn được bán.'],
  INSUFFICIENT_STOCK: [409, 'INSUFFICIENT_STOCK', 'Số lượng trong giỏ vượt tồn kho hiện có.'],
  SHIPPING_RATE_UNAVAILABLE: [409, 'SHIPPING_RATE_UNAVAILABLE', 'Khu vực giao hàng không còn khả dụng.'],
  SHIPPING_DESTINATION_UNMATCHED: [422, 'SHIPPING_DESTINATION_UNMATCHED', 'Khu vực giao hàng được chọn không khớp với địa chỉ nhận. Hãy chọn khu vực phù hợp với tỉnh, quận hoặc phường đã nhập.'],
  VOUCHER_UNAVAILABLE: [422, 'VOUCHER_UNAVAILABLE', 'Mã ưu đãi không hợp lệ hoặc đã hết hạn.'],
  VOUCHER_MINIMUM_NOT_MET: [422, 'VOUCHER_MINIMUM_NOT_MET', 'Đơn hàng chưa đạt giá trị tối thiểu của mã ưu đãi.'],
  VOUCHER_USAGE_LIMIT: [409, 'VOUCHER_USAGE_LIMIT', 'Mã ưu đãi đã hết lượt sử dụng.'],
  VOUCHER_USER_LIMIT: [409, 'VOUCHER_USER_LIMIT', 'Tài khoản đã dùng hết lượt của mã ưu đãi này.'],
  VOUCHER_NOT_ISSUED: [409, 'VOUCHER_NOT_ISSUED', 'Mã ưu đãi này chưa được cấp cho tài khoản.'],
  INSUFFICIENT_POINTS: [409, 'INSUFFICIENT_POINTS', 'Số dư điểm không đủ.'],
  POINTS_LIMIT_EXCEEDED: [409, 'POINTS_LIMIT_EXCEEDED', 'Số điểm dùng vượt giới hạn cho đơn hàng.'],
  LOYALTY_RULES_UNAVAILABLE: [503, 'LOYALTY_RULES_UNAVAILABLE', 'Cấu hình điểm thưởng chưa sẵn sàng.'],
  CHECKOUT_QUOTE_NOT_FOUND: [404, 'CHECKOUT_QUOTE_NOT_FOUND', 'Không tìm thấy báo giá thuộc tài khoản này.'],
  CHECKOUT_QUOTE_EXPIRED: [409, 'CHECKOUT_QUOTE_EXPIRED', 'Báo giá đã hết hạn. Hãy kiểm tra lại tổng tiền.'],
  CHECKOUT_QUOTE_MISMATCH: [409, 'CHECKOUT_QUOTE_MISMATCH', 'Thông tin không khớp với báo giá. Hãy kiểm tra lại tổng tiền.'],
  CHECKOUT_QUOTE_STALE: [409, 'CHECKOUT_QUOTE_STALE', 'Giá, tồn kho hoặc ưu đãi đã thay đổi. Hãy kiểm tra lại tổng tiền.'],
  IDEMPOTENCY_KEY_REUSED: [409, 'IDEMPOTENCY_KEY_REUSED', 'Khóa gửi lại đã được dùng cho yêu cầu khác. Hãy kiểm tra lại báo giá.'],
  ORDER_NOT_FOUND: [404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.'],
  ORDER_STATUS_UNCHANGED: [409, 'ORDER_STATUS_UNCHANGED', 'Đơn hàng đã ở trạng thái này.'],
  ORDER_CANNOT_BE_CANCELLED: [409, 'ORDER_CANNOT_BE_CANCELLED', 'Đơn hàng đã giao hoặc không thể hủy ở trạng thái hiện tại.'],
  ORDER_STATUS_TRANSITION_INVALID: [409, 'ORDER_STATUS_TRANSITION_INVALID', 'Trạng thái đơn hàng không thể chuyển theo bước này.'],
  WARRANTY_SERIALS_REQUIRED: [409, 'WARRANTY_SERIALS_REQUIRED', 'Cần gán đúng một Serial/IMEI cho từng sản phẩm trước khi chuyển sang đang giao.'],
  PAYMENT_ALREADY_PAID_CANNOT_CANCEL: [409, 'PAYMENT_ALREADY_PAID_CANNOT_CANCEL', 'Đơn đã thanh toán trực tuyến, không thể hủy từ màn hình xử lý đơn.'],
  PAYMENT_NOT_FOUND: [404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán của đơn hàng.'],
  PAYMENT_AMOUNT_MISMATCH: [409, 'PAYMENT_AMOUNT_MISMATCH', 'Số tiền VNPAY trả về không khớp với giao dịch.'],
  VNPAY_NOT_CONFIGURED: [503, 'VNPAY_NOT_CONFIGURED', 'Thanh toán VNPAY Sandbox chưa được cấu hình đầy đủ.'],
  VNPAY_QUERY_UNAVAILABLE: [503, 'VNPAY_QUERY_UNAVAILABLE', 'Chưa thể kiểm tra trạng thái giao dịch với VNPAY. Hãy thử lại sau.'],
  VNPAY_QUERY_INVALID_RESPONSE: [503, 'VNPAY_QUERY_INVALID_RESPONSE', 'VNPAY trả về phản hồi chưa xác minh được. Giao dịch vẫn đang chờ kiểm tra.'],
  VNPAY_QUERY_SIGNATURE_INVALID: [503, 'VNPAY_QUERY_SIGNATURE_INVALID', 'Không xác minh được phản hồi từ VNPAY. Giao dịch vẫn đang chờ kiểm tra.'],
  VNPAY_QUERY_REFERENCE_MISMATCH: [503, 'VNPAY_QUERY_REFERENCE_MISMATCH', 'Mã giao dịch VNPAY không khớp. Giao dịch vẫn đang chờ kiểm tra.'],
  VNPAY_QUERY_UNCONFIRMED: [503, 'VNPAY_QUERY_UNCONFIRMED', 'VNPAY chưa trả trạng thái cuối cùng. Đơn hàng vẫn đang chờ xác nhận.'],
};

function createOrdersService({
  model = defaultModel,
  mailer = emailService,
  gateway = vnpay,
  env = process.env,
  fetchImpl = fetch,
  logger = console,
} = {}) {
  const runningInTest = Boolean(process.env.NODE_TEST_CONTEXT);
  const allowEmailDelivery = !runningInTest || mailer !== emailService;

  function raiseIfError(result) {
    if (!result?.error) return result;
    const [status, code, message] = ERROR_MAP[result.error]
      || [409, result.error, 'Không thể hoàn tất thao tác đơn hàng.'];
    throw createApiError(status, code, message, result);
  }

  function paymentConfig() {
    return gateway.getConfig(env);
  }

  function createPaymentUrl(order, ipAddress) {
    const attempt = order.paymentAttempt;
    if (!attempt || attempt.status !== 'pending') return order;
    const expiresAt = new Date(attempt.expiresAt);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      return { ...order, paymentAttempt: { ...attempt, paymentUrl: null, expired: true } };
    }
    const paymentUrl = gateway.buildPaymentUrl({
      config: paymentConfig(),
      merchantReference: attempt.merchantReference,
      amountMinor: moneyToMinor(attempt.amount).toString(),
      orderNumber: order.orderNumber,
      ipAddress,
      createDate: attempt.vnpayCreateDate,
      expireDate: attempt.vnpayExpireDate,
    });
    return { ...order, paymentAttempt: { ...attempt, paymentUrl } };
  }

  async function sendOrderConfirmation(orderId) {
    if (!allowEmailDelivery || typeof model.claimOrderConfirmationEmail !== 'function') return;
    let delivery;
    try {
      delivery = await model.claimOrderConfirmationEmail(orderId);
      if (!delivery) return;
      await mailer.sendOrderConfirmationEmail({
        email: delivery.email,
        fullName: delivery.fullName,
        orderNumber: delivery.orderNumber,
        totalAmount: delivery.totalAmount,
        items: delivery.items,
        idempotencyKey: `gocdesk/order-confirmation/${delivery.orderId}`,
      });
    } catch (error) {
      if (delivery) {
        const errorCode = /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'DELIVERY_FAILED';
        const retryDelayMinutes = Math.min(60, 2 ** Math.min(Math.max(delivery.attempt - 1, 0), 6));
        try {
          await model.markOrderConfirmationEmailFailed(delivery.orderId, delivery.claimToken, errorCode, retryDelayMinutes);
        } catch { /* The lease lets a later retry safely reclaim the row. */ }
        logger.error('[order-confirmation-email]', { orderId: delivery.orderId, code: errorCode });
      } else {
        logger.error('[order-confirmation-email-queue]', {
          orderId: String(orderId),
          code: /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'QUEUE_UNAVAILABLE',
        });
      }
      return;
    }

    try {
      await model.markOrderConfirmationEmailSent(delivery.orderId, delivery.claimToken);
    } catch (error) {
      logger.error('[order-confirmation-email-state]', {
        orderId: delivery.orderId,
        code: /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'STATE_UPDATE_FAILED',
      });
    }
  }

  async function retryPendingConfirmationEmails() {
    if (typeof model.listRetryableOrderConfirmationIds !== 'function') return;
    let orderIds;
    try { orderIds = await model.listRetryableOrderConfirmationIds(10); }
    catch (error) {
      logger.error('[order-confirmation-email-retry]', {
        code: /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'QUEUE_UNAVAILABLE',
      });
      return;
    }
    for (const orderId of orderIds) await sendOrderConfirmation(orderId);
  }

  function buildOrderInfo(orderNumber) {
    return `Thanh toan don hang ${String(orderNumber).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}`;
  }

  async function applyVerifiedResult(result) {
    const applied = raiseIfError(await model.applyVnpayResult(result));
    if (applied.sendConfirmation) await sendOrderConfirmation(applied.orderId);
    return applied;
  }

  async function queryAndApply(payment, ipAddress) {
    const config = paymentConfig();
    if (!config.enabled) throw createApiError(...ERROR_MAP.VNPAY_NOT_CONFIGURED);
    let response;
    try {
      response = await gateway.queryTransaction({
        config,
        payment: {
          merchantReference: payment.merchantReference,
          transactionDate: payment.vnpayCreateDate || payment.transactionDate,
        },
        ipAddress,
        orderInfo: buildOrderInfo(payment.orderNumber),
        fetchImpl,
      });
    } catch (error) {
      const code = Object.hasOwn(ERROR_MAP, error.code) ? error.code : 'VNPAY_QUERY_UNAVAILABLE';
      throw createApiError(...ERROR_MAP[code]);
    }
    const expiry = new Date(payment.expiresAt || 0).getTime();
    const result = gateway.classifyQuery(response, { expired: Number.isFinite(expiry) && expiry <= Date.now() });
    if (!result) throw createApiError(...ERROR_MAP.VNPAY_QUERY_UNCONFIRMED);
    if (String(response.vnp_TmnCode || '') !== config.tmnCode) {
      throw createApiError(...ERROR_MAP.VNPAY_QUERY_REFERENCE_MISMATCH);
    }
    return applyVerifiedResult({
      merchantReference: payment.merchantReference,
      ...result,
      responseCode: result.responseCode,
      retryMinutes: 2,
    });
  }

  async function retryPendingPaymentReconciliations() {
    if (typeof model.claimDuePaymentReconciliations !== 'function') return;
    let claims;
    try { claims = await model.claimDuePaymentReconciliations(10); }
    catch (error) {
      logger.error('[vnpay-reconcile-claim]', {
        code: /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'QUEUE_UNAVAILABLE',
      });
      return;
    }
    for (const payment of claims) {
      try {
        await queryAndApply({ ...payment, vnpayCreateDate: payment.transactionDate }, '127.0.0.1');
      } catch (error) {
        const retryMinutes = Math.min(60, 2 ** Math.min(Math.max(payment.attempts - 1, 0), 6));
        try { await model.deferPaymentReconciliation(payment.id, payment.token, retryMinutes); }
        catch { /* The two-minute lease remains a recovery path after a process failure. */ }
        const code = /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'RECONCILE_FAILED';
        logger.error('[vnpay-reconcile]', { paymentId: payment.id, code });
      }
    }
  }

  const service = {
    paymentMethods: () => ({
      methods: [
        { code: 'cash_on_delivery', available: true },
        { code: 'vnpay', provider: 'VNPAY Sandbox', available: paymentConfig().enabled },
      ],
    }),
    quote: async (userId, input) => raiseIfError(await model.quote(userId, input)),
    createOrder: async (userId, input, { ipAddress } = {}) => {
      const useVnpay = (input.paymentMethod || 'cash_on_delivery') === 'vnpay';
      if (useVnpay && !paymentConfig().enabled) throw createApiError(...ERROR_MAP.VNPAY_NOT_CONFIGURED);
      const order = raiseIfError(await model.createOrder(userId, input));
      if (useVnpay) return createPaymentUrl(order, ipAddress);
      if (order?.id) await sendOrderConfirmation(order.id);
      return order;
    },
    listMine: (userId) => model.listMine(userId),
    retryPendingConfirmationEmails,
    retryPendingPaymentReconciliations,
    getMine: async (userId, orderId) => {
      const order = await model.getMine(userId, orderId);
      if (!order) throw createApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      return order;
    },
    getPaymentStatus: async (userId, orderId, ipAddress) => {
      const payment = await model.getPaymentForMember(userId, orderId);
      if (!payment) throw createApiError(...ERROR_MAP.PAYMENT_NOT_FOUND);
      const order = { id: orderId, orderNumber: payment.orderNumber, paymentAttempt: {
        merchantReference: payment.merchantReference, amount: payment.amount, currency: payment.currency,
        status: payment.paymentStatus, expiresAt: payment.expiresAt,
        vnpayCreateDate: payment.vnpayCreateDate, vnpayExpireDate: payment.vnpayExpireDate,
        reviewRequired: payment.reviewRequired,
      } };
      return {
        ...payment,
        paymentUrl: payment.paymentStatus === 'pending' && paymentConfig().enabled
          ? createPaymentUrl(order, ipAddress).paymentAttempt.paymentUrl : null,
      };
    },
    reconcileMemberPayment: async (userId, orderId, ipAddress) => {
      const payment = await model.getPaymentForMember(userId, orderId);
      if (!payment) throw createApiError(...ERROR_MAP.PAYMENT_NOT_FOUND);
      if (payment.paymentStatus === 'pending') await queryAndApply(payment, ipAddress);
      return service.getPaymentStatus(userId, orderId, ipAddress);
    },
    handleVnpayIpn: async (params) => {
      const config = paymentConfig();
      if (!config.enabled) return { RspCode: '99', Message: 'Configuration unavailable' };
      if (String(params.vnp_TmnCode || '') !== config.tmnCode
        || !gateway.verifyPaymentSignature(params, config.hashSecret)) {
        return { RspCode: '97', Message: 'Invalid signature' };
      }
      const result = gateway.classifyIpn(params);
      const merchantReference = String(params.vnp_TxnRef || '');
      if (!result || !/^[a-f0-9]{32}$/i.test(merchantReference)) {
        return { RspCode: '97', Message: 'Invalid request' };
      }
      try {
        const applied = await model.applyVnpayResult({
          merchantReference,
          ...result,
          failureCode: result.status === 'failed' ? result.responseCode : null,
        });
        if (applied.error === 'PAYMENT_NOT_FOUND') return { RspCode: '01', Message: 'Order not found' };
        if (applied.error === 'PAYMENT_AMOUNT_MISMATCH') return { RspCode: '04', Message: 'Invalid amount' };
        if (applied.error) return { RspCode: '99', Message: 'Unable to update order' };
        if (applied.sendConfirmation) await sendOrderConfirmation(applied.orderId);
        return { RspCode: '00', Message: 'Confirm Success' };
      } catch (error) {
        logger.error('[vnpay-ipn]', { code: /^[A-Za-z0-9_-]{1,80}$/.test(error.code || '') ? error.code : 'UPDATE_FAILED' });
        return { RspCode: '99', Message: 'Unable to update order' };
      }
    },
    handleVnpayReturn: async (params) => {
      const config = paymentConfig();
      let payment = null;
      if (config.enabled && String(params.vnp_TmnCode || '') === config.tmnCode
        && gateway.verifyPaymentSignature(params, config.hashSecret)
        && /^[a-f0-9]{32}$/i.test(String(params.vnp_TxnRef || ''))) {
        payment = await model.getPaymentByReference(String(params.vnp_TxnRef));
      }
      const clientOrigin = new URL(env.CLIENT_ORIGIN || 'http://127.0.0.1:3000');
      const destination = new URL('/checkout.html', clientOrigin);
      destination.searchParams.set('payment', payment ? 'returned' : 'unverified');
      if (payment) destination.searchParams.set('orderId', payment.orderId);
      return destination.toString();
    },
    listAdminPayments: (filters) => model.listAdminPayments(filters),
    listAdmin: () => model.listAdmin(),
    cancelMine: async (userId, orderId) => raiseIfError(await model.cancelOrder(orderId, userId, userId)),
    updateStatus: async (orderId, status, actorUserId, note) => (
      raiseIfError(await model.updateStatus(orderId, status, actorUserId, note))
    ),
  };

  if (!runningInTest && model === defaultModel) {
    if (!emailRetryWorker) {
      emailRetryWorker = setInterval(() => { void service.retryPendingConfirmationEmails(); }, EMAIL_RETRY_INTERVAL_MS);
      emailRetryWorker.unref();
    }
    if (!paymentReconcileWorker) {
      paymentReconcileWorker = setInterval(() => { void service.retryPendingPaymentReconciliations(); }, PAYMENT_RECONCILE_INTERVAL_MS);
      paymentReconcileWorker.unref();
    }
  }

  return service;
}

const defaultService = createOrdersService();

module.exports = { createOrdersService, defaultService };
