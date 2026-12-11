const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const gateway = require('../src/modules/payments/vnpay.gateway');

const secret = 'local-vnpay-sandbox-secret-for-tests';

function localConfig() {
  return gateway.getConfig({
    NODE_ENV: 'development',
    VNPAY_TMN_CODE: 'DEMOV210',
    VNPAY_HASH_SECRET: secret,
    VNPAY_RETURN_URL: 'http://127.0.0.1:3001/api/payments/vnpay/return',
    VNPAY_IPN_URL: 'http://127.0.0.1:3001/api/payments/vnpay/ipn',
  });
}

function signCallback(params) {
  return { ...params, vnp_SecureHash: gateway.signData(gateway.canonicalPaymentData(params), secret) };
}

test('payment signing and callbacks use URL-encoded VNPAY fields', () => {
  const params = {
    vnp_OrderInfo: 'Thanh toan A+B & C',
    vnp_ReturnUrl: 'https://example.test/return?x=1&y=2',
  };
  const encoded = 'vnp_OrderInfo=Thanh+toan+A%2BB+%26+C&vnp_ReturnUrl=https%3A%2F%2Fexample.test%2Freturn%3Fx%3D1%26y%3D2';
  assert.equal(gateway.canonicalPaymentData(params), encoded);
  const signature = crypto.createHmac('sha512', secret).update(encoded).digest('hex');
  assert.equal(gateway.verifyPaymentSignature({ ...params, vnp_SecureHash: signature }, secret), true);
  assert.equal(gateway.verifyPaymentSignature({ ...params, vnp_OrderInfo: 'changed', vnp_SecureHash: signature }, secret), false);
});

test('VNPAY payment URL uses sandbox, VND minor units, Vietnam expiry and a valid HMAC', () => {
  const config = localConfig();
  assert.equal(config.enabled, true);
  const url = new URL(gateway.buildPaymentUrl({
    config,
    merchantReference: '0123456789abcdef0123456789abcdef',
    amountMinor: '12550000',
    orderNumber: 'GD-1255',
    ipAddress: '::ffff:127.0.0.1',
    createDate: '20261203153000',
    expireDate: '20261203154500',
  }));
  assert.equal(url.origin + url.pathname, gateway.PAYMENT_URL);
  assert.equal(url.searchParams.get('vnp_Amount'), '12550000');
  assert.equal(url.searchParams.get('vnp_CurrCode'), 'VND');
  assert.equal(url.searchParams.get('vnp_IpAddr'), '127.0.0.1');
  assert.equal(url.searchParams.get('vnp_ExpireDate'), '20261203154500');
  assert.equal(gateway.verifyPaymentSignature(Object.fromEntries(url.searchParams), secret), true);
  url.searchParams.set('vnp_Amount', '1');
  assert.equal(gateway.verifyPaymentSignature(Object.fromEntries(url.searchParams), secret), false);
});

test('VNPAY is disabled without complete credentials or safe callback URLs', () => {
  assert.equal(gateway.getConfig({}).enabled, false);
  assert.equal(gateway.getConfig({
    NODE_ENV: 'production', VNPAY_TMN_CODE: 'DEMOV210', VNPAY_HASH_SECRET: secret,
    VNPAY_RETURN_URL: 'http://127.0.0.1:3000/return', VNPAY_IPN_URL: 'https://example.test/ipn',
  }).enabled, false);
  assert.equal(gateway.getConfig({
    NODE_ENV: 'production', VNPAY_TMN_CODE: 'DEMOV210', VNPAY_HASH_SECRET: secret,
    VNPAY_RETURN_URL: 'https://example.test/return', VNPAY_IPN_URL: 'https://example.test/ipn',
  }).enabled, true);
});

test('callback verification rejects repeated parameters, wrong merchant and modified fields', () => {
  const callback = signCallback({
    vnp_TmnCode: 'DEMOV210', vnp_TxnRef: '0123456789abcdef0123456789abcdef',
    vnp_Amount: '12550000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00',
  });
  assert.equal(gateway.verifyPaymentSignature(callback, secret), true);
  assert.equal(gateway.verifyPaymentSignature({ ...callback, vnp_Amount: ['1', '2'] }, secret), false);
  assert.deepEqual(gateway.classifyIpn(callback), {
    status: 'succeeded', amountMinor: '12550000', responseCode: '00',
    providerTransactionId: null, gatewayEventId: null,
  });
  assert.equal(gateway.classifyIpn({ ...callback, vnp_Amount: 'oops' }), null);
});

test('QueryDR request signs the ordered pipe payload and accepts only signed responses', () => {
  const config = localConfig();
  const request = gateway.createQueryRequest({
    config,
    payment: { merchantReference: '0123456789abcdef0123456789abcdef', transactionDate: '20261203153000' },
    ipAddress: '::1',
    orderInfo: 'Thanh toan don hang GD-1255',
    now: new Date('2026-12-03T08:35:00.000Z'),
  });
  const data = [request.vnp_RequestId, request.vnp_Version, request.vnp_Command, request.vnp_TmnCode,
    request.vnp_TxnRef, request.vnp_TransactionDate, request.vnp_CreateDate,
    request.vnp_IpAddr, request.vnp_OrderInfo].join('|');
  assert.equal(request.vnp_SecureHash, gateway.signData(data, secret));
  assert.equal(request.vnp_IpAddr, '127.0.0.1');

  const fields = [
    'vnp_ResponseId', 'vnp_Command', 'vnp_ResponseCode', 'vnp_Message', 'vnp_TmnCode',
    'vnp_TxnRef', 'vnp_Amount', 'vnp_BankCode', 'vnp_PayDate', 'vnp_TransactionNo',
    'vnp_TransactionType', 'vnp_TransactionStatus', 'vnp_OrderInfo', 'vnp_PromotionCode',
    'vnp_PromotionAmount',
  ];
  const response = Object.fromEntries(fields.map((field) => [field, '']));
  Object.assign(response, {
    vnp_ResponseCode: '00', vnp_TmnCode: 'DEMOV210', vnp_TxnRef: request.vnp_TxnRef,
    vnp_Amount: '12550000', vnp_TransactionStatus: '00',
  });
  response.vnp_SecureHash = gateway.signData(fields.map((field) => response[field]).join('|'), secret);
  assert.equal(gateway.verifyQueryResponse(response, secret), true);
  assert.equal(gateway.classifyQuery(response).status, 'succeeded');
  assert.equal(gateway.verifyQueryResponse({ ...response, vnp_Amount: '1' }, secret), false);
});
