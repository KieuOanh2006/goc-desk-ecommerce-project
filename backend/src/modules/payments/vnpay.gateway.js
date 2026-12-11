const crypto = require('node:crypto');

const PAYMENT_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const QUERY_URL = 'https://sandbox.vnpayment.vn/merchant_webapi/api/transaction';
const QUERY_RESPONSE_FIELDS = [
  'vnp_ResponseId', 'vnp_Command', 'vnp_ResponseCode', 'vnp_Message', 'vnp_TmnCode',
  'vnp_TxnRef', 'vnp_Amount', 'vnp_BankCode', 'vnp_PayDate', 'vnp_TransactionNo',
  'vnp_TransactionType', 'vnp_TransactionStatus', 'vnp_OrderInfo', 'vnp_PromotionCode',
  'vnp_PromotionAmount',
];

function valueString(value) {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function canonicalPaymentData(params) {
  return Object.keys(params)
    .filter((key) => key.startsWith('vnp_') && !['vnp_SecureHash', 'vnp_SecureHashType'].includes(key))
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(valueString(params[key])).replace(/%20/g, '+')}`)
    .join('&');
}

function signData(data, secret) {
  return crypto.createHmac('sha512', secret).update(data, 'utf8').digest('hex');
}

function signaturesMatch(expected, supplied) {
  if (!/^[a-f0-9]{128}$/i.test(String(expected || '')) || !/^[a-f0-9]{128}$/i.test(String(supplied || ''))) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(supplied, 'hex'));
}

function verifyPaymentSignature(params, secret) {
  if (!secret || !params || typeof params !== 'object' || Array.isArray(params)) return false;
  if (Object.values(params).some(Array.isArray)) return false;
  return signaturesMatch(signData(canonicalPaymentData(params), secret), params.vnp_SecureHash);
}

function getConfig(env = process.env) {
  const tmnCode = String(env.VNPAY_TMN_CODE || '').trim();
  const hashSecret = String(env.VNPAY_HASH_SECRET || '').trim();
  const returnUrl = String(env.VNPAY_RETURN_URL || '').trim();
  const ipnUrl = String(env.VNPAY_IPN_URL || '').trim();
  let validUrls = false;
  try {
    const parsedReturn = new URL(returnUrl);
    const parsedIpn = new URL(ipnUrl);
    const localDevelopment = env.NODE_ENV === 'development'
      && [parsedReturn.hostname, parsedIpn.hostname].every((host) => ['localhost', '127.0.0.1', '::1'].includes(host));
    validUrls = [parsedReturn, parsedIpn].every((url) => !url.username && !url.password && ['https:', ...(localDevelopment ? ['http:'] : [])].includes(url.protocol));
  } catch { validUrls = false; }
  return {
    enabled: /^[A-Za-z0-9]{8}$/.test(tmnCode) && hashSecret.length >= 16 && validUrls,
    tmnCode,
    hashSecret,
    returnUrl,
    ipnUrl,
    paymentUrl: PAYMENT_URL,
    queryUrl: QUERY_URL,
  };
}

function formatGatewayDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

function safeIpAddress(value) {
  const input = String(value || '').trim().replace(/^::ffff:/, '');
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(input)) return input;
  if (input === '::1' || input === 'localhost') return '127.0.0.1';
  if (/^[a-f0-9:]+$/i.test(input) && input.includes(':')) return input.slice(0, 45);
  return '127.0.0.1';
}

function buildPaymentUrl({ config, merchantReference, amountMinor, orderNumber, ipAddress, createDate, expireDate }) {
  if (!config?.enabled) throw Object.assign(new Error('VNPAY_NOT_CONFIGURED'), { code: 'VNPAY_NOT_CONFIGURED' });
  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: config.tmnCode,
    vnp_Amount: String(amountMinor),
    vnp_CurrCode: 'VND',
    vnp_TxnRef: merchantReference,
    vnp_OrderInfo: `Thanh toan don hang ${String(orderNumber).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}`,
    vnp_OrderType: 'other',
    vnp_Locale: 'vn',
    vnp_ReturnUrl: config.returnUrl,
    vnp_IpAddr: safeIpAddress(ipAddress),
    vnp_CreateDate: createDate,
    vnp_ExpireDate: expireDate,
  };
  const query = canonicalPaymentData(params);
  const signature = signData(query, config.hashSecret);
  return `${config.paymentUrl}?${query}&vnp_SecureHash=${signature}`;
}

function createQueryRequest({ config, payment, ipAddress, now = new Date(), orderInfo }) {
  if (!config?.enabled) throw Object.assign(new Error('VNPAY_NOT_CONFIGURED'), { code: 'VNPAY_NOT_CONFIGURED' });
  const params = {
    vnp_RequestId: crypto.randomBytes(16).toString('hex'),
    vnp_Version: '2.1.0',
    vnp_Command: 'querydr',
    vnp_TmnCode: config.tmnCode,
    vnp_TxnRef: payment.merchantReference,
    vnp_TransactionDate: payment.transactionDate || payment.vnpayCreateDate,
    vnp_CreateDate: formatGatewayDate(now),
    vnp_IpAddr: safeIpAddress(ipAddress),
    vnp_OrderInfo: orderInfo,
  };
  const data = [
    params.vnp_RequestId, params.vnp_Version, params.vnp_Command, params.vnp_TmnCode,
    params.vnp_TxnRef, params.vnp_TransactionDate, params.vnp_CreateDate,
    params.vnp_IpAddr, params.vnp_OrderInfo,
  ].join('|');
  return { ...params, vnp_SecureHash: signData(data, config.hashSecret) };
}

function verifyQueryResponse(response, secret) {
  if (!response || typeof response !== 'object' || Array.isArray(response)) return false;
  const data = QUERY_RESPONSE_FIELDS.map((field) => valueString(response[field])).join('|');
  return signaturesMatch(signData(data, secret), response.vnp_SecureHash);
}

async function queryTransaction({ config, payment, ipAddress, orderInfo, fetchImpl = fetch }) {
  const payload = createQueryRequest({ config, payment, ipAddress, orderInfo });
  const response = await fetchImpl(config.queryUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw Object.assign(new Error('VNPAY_QUERY_UNAVAILABLE'), { code: 'VNPAY_QUERY_UNAVAILABLE' });
  let result;
  try { result = await response.json(); } catch {
    throw Object.assign(new Error('VNPAY_QUERY_INVALID_RESPONSE'), { code: 'VNPAY_QUERY_INVALID_RESPONSE' });
  }
  if (!verifyQueryResponse(result, config.hashSecret)) {
    throw Object.assign(new Error('VNPAY_QUERY_SIGNATURE_INVALID'), { code: 'VNPAY_QUERY_SIGNATURE_INVALID' });
  }
  if (String(result.vnp_TxnRef || '') !== String(payment.merchantReference)) {
    throw Object.assign(new Error('VNPAY_QUERY_REFERENCE_MISMATCH'), { code: 'VNPAY_QUERY_REFERENCE_MISMATCH' });
  }
  return result;
}

function classifyIpn(params) {
  const amount = String(params?.vnp_Amount || '');
  if (!/^\d{1,12}$/.test(amount)) return null;
  const responseCode = String(params.vnp_ResponseCode || '');
  const transactionStatus = String(params.vnp_TransactionStatus || '');
  let status = 'failed';
  if (responseCode === '00' && transactionStatus === '00') status = 'succeeded';
  else if (responseCode === '00' && transactionStatus === '01') status = 'pending';
  return {
    status,
    amountMinor: amount,
    responseCode: /^[0-9]{2}$/.test(responseCode) ? responseCode : 'UNKNOWN',
    providerTransactionId: String(params.vnp_TransactionNo || '').slice(0, 120) || null,
    gatewayEventId: String(params.vnp_TransactionNo || '').slice(0, 120) || null,
  };
}

function classifyQuery(response, { expired = false } = {}) {
  const responseCode = String(response?.vnp_ResponseCode || '');
  const transactionStatus = String(response?.vnp_TransactionStatus || '');
  const amount = String(response?.vnp_Amount || '');
  if (!/^\d{1,12}$/.test(amount)) return null;
  let status = 'pending';
  if (responseCode === '00' && transactionStatus === '00') status = 'succeeded';
  else if (responseCode === '00' && transactionStatus === '01') status = 'pending';
  else if (responseCode === '00' && transactionStatus && transactionStatus !== '01') status = 'failed';
  else if (responseCode === '91' && expired) status = 'not_found';
  return {
    status,
    amountMinor: amount,
    responseCode: /^[0-9]{2}$/.test(responseCode) ? responseCode : 'UNKNOWN',
    providerTransactionId: String(response.vnp_TransactionNo || '').slice(0, 120) || null,
    gatewayEventId: String(response.vnp_TransactionNo || '').slice(0, 120) || null,
  };
}

module.exports = {
  PAYMENT_URL,
  QUERY_URL,
  buildPaymentUrl,
  canonicalPaymentData,
  classifyIpn,
  classifyQuery,
  createQueryRequest,
  formatGatewayDate,
  getConfig,
  queryTransaction,
  safeIpAddress,
  signData,
  verifyPaymentSignature,
  verifyQueryResponse,
};
