const nodemailer = require('nodemailer');
const parseAddressList = require('nodemailer/lib/addressparser');
const { google } = require('googleapis');
const { createApiError } = require('../../middlewares/error-handler');

const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const GMAIL_API_TIMEOUT_MS = 10000;
const EMAIL_SUBJECT_PREFIX = '[Góc Desk]';
let cachedGmailApi;

function getEmailProvider() {
  const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase() || 'smtp';
  if (!['disabled', 'smtp', 'resend', 'gmail_api'].includes(provider)) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['EMAIL_PROVIDER must be disabled, smtp, resend, or gmail_api'];
    throw error;
  }
  return provider;
}

function getSmtpConfiguration() {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.MAIL_FROM?.trim() || process.env.SMTP_FROM?.trim();
  const username = process.env.SMTP_USER?.trim();
  const rawPort = process.env.SMTP_PORT?.trim();
  const rawSecure = process.env.SMTP_SECURE?.trim().toLowerCase();
  const port = Number(rawPort);
  const secure = rawSecure === 'true';
  const password = (process.env.SMTP_PASSWORD || '').replace(/\s+/g, '');
  const missing = [];
  if (!host) missing.push('SMTP_HOST');
  if (!rawPort || !Number.isInteger(port) || port < 1 || port > 65535) missing.push('SMTP_PORT');
  if (!['true', 'false'].includes(rawSecure)) missing.push('SMTP_SECURE');
  if (!username) missing.push('SMTP_USER');
  if (!password) missing.push('SMTP_PASSWORD');
  if (!from) missing.push('MAIL_FROM');
  if (missing.length) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = missing;
    throw error;
  }
  if (host.toLowerCase() === 'smtp.gmail.com' && !/^[A-Za-z]{16}$/.test(password)) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['SMTP_PASSWORD (Google App Password must contain 16 characters)'];
    throw error;
  }

  return { host, from, port, secure, username, password };
}

function getResendConfiguration() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  const missing = [];
  if (!apiKey) missing.push('RESEND_API_KEY');
  if (!from) missing.push('MAIL_FROM');
  if (missing.length) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = missing;
    throw error;
  }
  return { apiKey, from };
}

function getGmailApiConfiguration() {
  const clientId = process.env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN?.trim();
  const senderEmail = process.env.GMAIL_SENDER_EMAIL?.trim();
  const from = process.env.MAIL_FROM?.trim();
  const missing = [];
  if (!clientId) missing.push('GMAIL_CLIENT_ID');
  if (!clientSecret) missing.push('GMAIL_CLIENT_SECRET');
  if (!refreshToken) missing.push('GMAIL_REFRESH_TOKEN');
  if (!senderEmail) missing.push('GMAIL_SENDER_EMAIL');
  if (!from) missing.push('MAIL_FROM');
  if (missing.length) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = missing;
    throw error;
  }

  const sender = parseAddressList(senderEmail).filter((address) => address.address);
  const fromAddresses = parseAddressList(from).filter((address) => address.address);
  if (sender.length !== 1 || fromAddresses.length !== 1
    || sender[0].address.toLowerCase() !== senderEmail.toLowerCase()
    || fromAddresses[0].address.toLowerCase() !== senderEmail.toLowerCase()) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['GMAIL_SENDER_EMAIL and MAIL_FROM must use the authorized Gmail address'];
    throw error;
  }

  return { clientId, clientSecret, refreshToken, senderEmail, from };
}

function getVerificationUrl() {
  const clientOrigins = (process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const allowedOrigins = [];
  for (const value of clientOrigins) {
    try {
      const origin = new URL(value);
      if (['http:', 'https:'].includes(origin.protocol) && !origin.username && !origin.password) {
        allowedOrigins.push(origin.origin);
      }
    } catch { /* Invalid origins are excluded from verification links. */ }
  }

  let verificationUrl;
  try {
    verificationUrl = process.env.EMAIL_VERIFICATION_URL
      ? new URL(process.env.EMAIL_VERIFICATION_URL)
      : new URL('/account.html', allowedOrigins[0]);
  } catch {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['CLIENT_ORIGIN or EMAIL_VERIFICATION_URL'];
    throw error;
  }

  if (!['http:', 'https:'].includes(verificationUrl.protocol)
    || verificationUrl.username || verificationUrl.password
    || !allowedOrigins.includes(verificationUrl.origin)
    || (process.env.NODE_ENV === 'production' && verificationUrl.protocol !== 'https:')) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['EMAIL_VERIFICATION_URL must use an allowed CLIENT_ORIGIN'];
    throw error;
  }

  return verificationUrl;
}

function getNewsletterPreferencesUrl() {
  const origins = (process.env.CLIENT_ORIGIN || '')
    .split(',').map((value) => value.trim()).filter(Boolean);
  const allowedOrigins = [];
  for (const value of origins) {
    try {
      const origin = new URL(value);
      if (['http:', 'https:'].includes(origin.protocol) && !origin.username && !origin.password) allowedOrigins.push(origin.origin);
    } catch { /* Invalid client origins cannot be used in an email. */ }
  }
  if (!allowedOrigins.length) {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['CLIENT_ORIGIN'];
    throw error;
  }
  const url = new URL('/newsletter-preferences.html', allowedOrigins[0]);
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email service is not configured.');
    error.missing = ['HTTPS CLIENT_ORIGIN for newsletter links'];
    throw error;
  }
  return url;
}

function getMailConfiguration() {
  const provider = getEmailProvider();
  if (provider === 'disabled') {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email delivery is disabled.');
    error.missing = ['EMAIL_PROVIDER is disabled'];
    throw error;
  }
  const transport = provider === 'resend'
    ? getResendConfiguration()
    : provider === 'gmail_api' ? getGmailApiConfiguration() : getSmtpConfiguration();
  return { ...transport, provider, verificationUrl: getVerificationUrl() };
}

function createTransport(configuration = getSmtpConfiguration()) {
  return nodemailer.createTransport({
    host: configuration.host,
    port: configuration.port,
    secure: configuration.secure,
    requireTLS: !configuration.secure,
    tls: { minVersion: 'TLSv1.2' },
    auth: { user: configuration.username, pass: configuration.password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  });
}

function getGmailApiClient(configuration) {
  const cachedConfiguration = cachedGmailApi?.configuration;
  const matchesCachedConfiguration = cachedConfiguration
    && cachedConfiguration.clientId === configuration.clientId
    && cachedConfiguration.clientSecret === configuration.clientSecret
    && cachedConfiguration.refreshToken === configuration.refreshToken;
  if (matchesCachedConfiguration) return cachedGmailApi.client;

  const auth = new google.auth.OAuth2({
    clientId: configuration.clientId,
    clientSecret: configuration.clientSecret,
    transporterOptions: { timeout: GMAIL_API_TIMEOUT_MS },
  });
  auth.setCredentials({ refresh_token: configuration.refreshToken });
  const client = google.gmail({ version: 'v1', auth });
  cachedGmailApi = {
    configuration: {
      clientId: configuration.clientId,
      clientSecret: configuration.clientSecret,
      refreshToken: configuration.refreshToken,
    },
    client,
  };
  return client;
}

async function deliverEmail(configuration, message) {
  if (configuration.provider === 'disabled') {
    const error = createApiError(503, 'EMAIL_SERVICE_UNAVAILABLE', 'Email delivery is disabled.');
    error.missing = ['EMAIL_PROVIDER is disabled'];
    throw error;
  }

  if (configuration.provider === 'resend') {
    let response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${configuration.apiKey}`,
          'Content-Type': 'application/json',
          ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: configuration.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      error.code ||= 'RESEND_NETWORK_ERROR';
      throw error;
    }
    if (!response.ok) {
      const error = new Error('Resend rejected the email request.');
      error.code = 'RESEND_REQUEST_FAILED';
      throw error;
    }
    return;
  }

  if (configuration.provider === 'gmail_api') {
    const mimeTransport = nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
      newline: 'unix',
    });
    let raw;
    try {
      const mimeMessage = await mimeTransport.sendMail({ ...message, from: configuration.from });
      raw = mimeMessage.message.toString('base64url');
    } finally {
      mimeTransport.close();
    }

    const gmail = getGmailApiClient(configuration);
    try {
      await gmail.users.messages.send({
        userId: 'me',
        requestBody: { raw },
      }, { timeout: GMAIL_API_TIMEOUT_MS });
    } catch (cause) {
      const status = Number(cause?.response?.status || cause?.code);
      const providerError = cause?.response?.data?.error;
      const error = new Error('Gmail API rejected the email request.');
      error.code = status === 401 || status === 403 || providerError === 'invalid_grant'
        ? 'GMAIL_API_AUTH_FAILED'
        : status === 429 ? 'GMAIL_API_RATE_LIMITED' : 'GMAIL_API_SEND_FAILED';
      throw error;
    }
    return;
  }

  const transport = createTransport(configuration);
  try {
    const smtpMessage = { ...message, from: configuration.from };
    delete smtpMessage.idempotencyKey;
    await transport.sendMail(smtpMessage);
  } finally {
    transport.close();
  }
}

function assertConfigured() {
  getMailConfiguration();
}

async function sendVerificationEmail({ email, fullName, token }) {
  const config = getMailConfiguration();
  const verificationUrl = new URL(config.verificationUrl);
  verificationUrl.searchParams.set('token', token);
  await deliverEmail(config, {
      to: email,
      subject: `${EMAIL_SUBJECT_PREFIX} Xác minh email`,
      text: `Xin chào ${fullName},\n\nMở liên kết sau trong vòng 24 giờ để xác minh email:\n${verificationUrl.toString()}\n\nNếu bạn không yêu cầu đăng ký, hãy bỏ qua thư này.`,
  });
}

async function sendStaffInvitationEmail({ email, fullName, token }) {
  const config = getMailConfiguration();
  const invitationUrl = new URL(config.verificationUrl);
  invitationUrl.searchParams.set('invitation', token);
  await deliverEmail(config, {
      to: email,
      subject: `${EMAIL_SUBJECT_PREFIX} Lời mời tham gia đội ngũ`,
      text: `Xin chào ${fullName},\n\nBạn được mời tham gia đội ngũ Góc Desk. Mở liên kết sau trong vòng 24 giờ để xác nhận lời mời và đặt mật khẩu ban đầu:\n${invitationUrl.toString()}\n\nNếu bạn không mong đợi lời mời này, hãy bỏ qua email.`,
  });
}

async function sendPasswordResetEmail({ email, fullName, token }) {
  const config = getMailConfiguration();
  const resetUrl = new URL(config.verificationUrl);
  resetUrl.searchParams.set('resetPassword', token);
  await deliverEmail(config, {
      to: email,
      subject: `${EMAIL_SUBJECT_PREFIX} Đặt lại mật khẩu`,
      text: `Xin chào ${fullName},\n\nMở liên kết sau trong vòng 60 phút để đặt lại mật khẩu Góc Desk:\n${resetUrl.toString()}\n\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.`,
  });
}

async function sendOrderConfirmationEmail({ email, fullName, orderNumber, totalAmount, items, idempotencyKey }) {
  const config = getMailConfiguration();
  const itemLines = items.map((item) => (
    `- ${item.productName} × ${item.quantity}: ${item.lineTotal} VND`
  ));
  await deliverEmail(config, {
    to: email,
    subject: `${EMAIL_SUBJECT_PREFIX} Xác nhận đơn hàng ${orderNumber}`,
    text: [
      `Xin chào ${fullName},`,
      '',
      `Góc Desk đã nhận được đơn hàng ${orderNumber}.`,
      '',
      'Sản phẩm:',
      ...itemLines,
      '',
      `Tổng thanh toán: ${totalAmount} VND`,
      '',
      'Bạn có thể đăng nhập vào tài khoản để theo dõi trạng thái đơn hàng. Cảm ơn bạn đã mua sắm tại Góc Desk.',
    ].join('\n'),
    idempotencyKey,
    messageId: `<gocdesk-order-${orderNumber}@gocdesk.local>`,
  });
}

async function sendNewsletterConfirmationEmail({ email, token }) {
  const config = getMailConfiguration();
  const confirmationUrl = getNewsletterPreferencesUrl();
  confirmationUrl.searchParams.set('confirm', token);
  await deliverEmail(config, {
    to: email,
    subject: `${EMAIL_SUBJECT_PREFIX} Xác nhận đăng ký nhận tin`,
    text: [
      'Bạn vừa yêu cầu nhận email cập nhật từ Góc Desk.',
      '',
      'Mở trang sau và bấm “Xác nhận đăng ký” để hoàn tất. Liên kết có hiệu lực trong 24 giờ:',
      confirmationUrl.toString(),
      '',
      'Nếu bạn không yêu cầu nhận tin, hãy bỏ qua email này.',
    ].join('\n'),
  });
}

async function sendNewsletterCampaignEmail({ email, subject, body, unsubscribeToken }) {
  const config = getMailConfiguration();
  const unsubscribeUrl = getNewsletterPreferencesUrl();
  unsubscribeUrl.searchParams.set('unsubscribe', unsubscribeToken);
  await deliverEmail(config, {
    to: email,
    subject: `${EMAIL_SUBJECT_PREFIX} ${subject}`,
    text: [
      body,
      '',
      'Bạn nhận email này vì đã xác nhận đăng ký nhận tin từ Góc Desk.',
      'Nếu không muốn nhận email tiếp theo, hãy mở liên kết sau và xác nhận hủy đăng ký:',
      unsubscribeUrl.toString(),
    ].join('\n'),
  });
}

async function sendNewsletterTestEmail({ email, subject, body }) {
  const config = getMailConfiguration();
  await deliverEmail(config, {
    to: email,
    subject: `${EMAIL_SUBJECT_PREFIX} [Bản gửi thử] ${subject}`,
    text: [`Đây là email xem trước nội dung bản tin.`, '', body].join('\n'),
  });
}

module.exports = {
  assertConfigured,
  createTransport,
  deliverEmail,
  getEmailProvider,
  getGmailApiConfiguration,
  GMAIL_SEND_SCOPE,
  getMailConfiguration,
  getNewsletterPreferencesUrl,
  getResendConfiguration,
  getSmtpConfiguration,
  sendOrderConfirmationEmail,
  sendNewsletterCampaignEmail,
  sendNewsletterConfirmationEmail,
  sendNewsletterTestEmail,
  sendStaffInvitationEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
};
