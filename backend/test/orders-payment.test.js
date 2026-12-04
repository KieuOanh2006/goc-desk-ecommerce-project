const assert = require('node:assert/strict');
const test = require('node:test');
const { createOrdersService } = require('../src/modules/orders/orders.service');

function createGateway(overrides = {}) {
  return {
    getConfig: () => ({ enabled: true, tmnCode: 'DEMOV210', hashSecret: 'sandbox-test-secret' }),
    buildPaymentUrl: ({ merchantReference, amountMinor }) => `https://sandbox.test/pay?ref=${merchantReference}&amount=${amountMinor}`,
    verifyPaymentSignature: () => true,
    classifyIpn: () => ({ status: 'succeeded', amountMinor: '30000000', responseCode: '00', providerTransactionId: 'VNPAY-1', gatewayEventId: 'VNPAY-1' }),
    ...overrides,
  };
}

test('online order returns a signed provider URL and does not send a COD confirmation email', async () => {
  let emailClaims = 0;
  const model = {
    async createOrder() {
      return {
        id: '101', orderNumber: 'GD-101', status: 'pending_payment', paymentMethod: 'vnpay',
        paymentStatus: 'pending', paymentAttempt: {
          merchantReference: '0123456789abcdef0123456789abcdef', amount: '300000.00', currency: 'VND',
          status: 'pending', expiresAt: new Date(Date.now() + 600_000).toISOString(),
          vnpayCreateDate: '20261203153000', vnpayExpireDate: '20261203154500',
        },
      };
    },
    async claimOrderConfirmationEmail() { emailClaims += 1; return null; },
  };
  const service = createOrdersService({ model, gateway: createGateway(), mailer: { async sendOrderConfirmationEmail() {} } });
  const order = await service.createOrder('5', { paymentMethod: 'vnpay' }, { ipAddress: '127.0.0.1' });
  assert.equal(order.status, 'pending_payment');
  assert.match(order.paymentAttempt.paymentUrl, /sandbox\.test\/pay/);
  assert.match(order.paymentAttempt.paymentUrl, /amount=30000000/);
  assert.equal(emailClaims, 0);
});

test('VNPAY cannot create a reserved order when sandbox configuration is missing', async () => {
  let created = false;
  const model = { async createOrder() { created = true; return { id: '102' }; } };
  const service = createOrdersService({
    model,
    gateway: createGateway({ getConfig: () => ({ enabled: false }) }),
  });
  await assert.rejects(service.createOrder('5', { paymentMethod: 'vnpay' }), (error) => error.code === 'VNPAY_NOT_CONFIGURED');
  assert.equal(created, false);
});

test('verified IPN triggers one confirmation dispatch only when the model settles the order', async () => {
  let applyCount = 0;
  let emailCount = 0;
  const model = {
    async applyVnpayResult(input) {
      applyCount += 1;
      assert.equal(input.merchantReference, '0123456789abcdef0123456789abcdef');
      return { orderId: '103', status: 'paid', sendConfirmation: applyCount === 1 };
    },
    async claimOrderConfirmationEmail() {
      return { orderId: '103', email: 'member@example.test', fullName: 'Member', orderNumber: 'GD-103',
        totalAmount: '300000.00', items: [], attempt: 1, claimToken: 'claim-1' };
    },
    async markOrderConfirmationEmailSent() {},
  };
  const service = createOrdersService({
    model,
    gateway: createGateway(),
    mailer: { async sendOrderConfirmationEmail() { emailCount += 1; } },
    logger: { error() {} },
  });
  const params = {
    vnp_TmnCode: 'DEMOV210', vnp_TxnRef: '0123456789abcdef0123456789abcdef',
    vnp_Amount: '30000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00',
  };
  assert.deepEqual(await service.handleVnpayIpn(params), { RspCode: '00', Message: 'Confirm Success' });
  assert.deepEqual(await service.handleVnpayIpn(params), { RspCode: '00', Message: 'Confirm Success' });
  assert.equal(applyCount, 2);
  assert.equal(emailCount, 1);
});
