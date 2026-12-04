process.env.EMAIL_PROVIDER = 'smtp';
delete process.env.RESEND_API_KEY;

const assert = require('node:assert/strict');
const test = require('node:test');
const emailService = require('../src/modules/auth/email.service');
const nodemailer = require('nodemailer');

const EMAIL_VARIABLES = [
  'EMAIL_PROVIDER', 'RESEND_API_KEY', 'MAIL_FROM', 'CLIENT_ORIGIN', 'EMAIL_VERIFICATION_URL', 'NODE_ENV',
  'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM',
];

function withEnvironment(values, callback) {
  const previous = new Map(EMAIL_VARIABLES.map((name) => [name, process.env[name]]));
  for (const name of EMAIL_VARIABLES) delete process.env[name];
  Object.assign(process.env, values);
  return Promise.resolve().then(callback).finally(() => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

test('Resend configuration validates its API key and same-origin verification page', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_test_key',
    MAIL_FROM: 'Góc Desk <verify@gocdesk.example>',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, () => {
    const config = emailService.getMailConfiguration();
    assert.equal(config.provider, 'resend');
    assert.equal(config.apiKey, 're_test_key');
    assert.equal(config.verificationUrl.toString(), 'https://gocdesk.example/account.html');
  });
});

test('Resend sends transactional account and order emails through HTTPS API', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_test_key',
    MAIL_FROM: 'Góc Desk <verify@gocdesk.example>',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, async () => {
    const originalFetch = global.fetch;
    const requests = [];
    global.fetch = async (url, options) => {
      requests.push({ url, options });
      return { ok: true };
    };

    try {
      await emailService.sendVerificationEmail({ email: 'member@example.test', fullName: 'Member', token: 'verify-token' });
      await emailService.sendStaffInvitationEmail({ email: 'staff@example.test', fullName: 'Staff', token: 'invite-token' });
      await emailService.sendPasswordResetEmail({ email: 'member@example.test', fullName: 'Member', token: 'reset-token' });
      await emailService.sendOrderConfirmationEmail({
        email: 'member@example.test', fullName: 'Member', orderNumber: 'GD123', totalAmount: '250000.00',
        items: [{ productName: 'Bàn làm việc', quantity: 1, lineTotal: '250000.00' }],
        idempotencyKey: 'gocdesk/order-confirmation/123',
      });
    } finally {
      global.fetch = originalFetch;
    }

    assert.equal(requests.length, 4);
    for (const request of requests) {
      assert.equal(request.url, 'https://api.resend.com/emails');
      assert.equal(request.options.method, 'POST');
      assert.equal(request.options.headers.Authorization, 'Bearer re_test_key');
    }
    const messages = requests.map((request) => JSON.parse(request.options.body));
    assert.deepEqual(messages.map((message) => message.to[0]), [
      'member@example.test', 'staff@example.test', 'member@example.test', 'member@example.test',
    ]);
    assert.match(messages[0].text, /\?token=verify-token/);
    assert.match(messages[1].text, /\?invitation=invite-token/);
    assert.match(messages[2].text, /\?resetPassword=reset-token/);
    assert.equal(requests[3].options.headers['Idempotency-Key'], 'gocdesk/order-confirmation/123');
    assert.match(messages[3].subject, /GD123/);
    assert.match(messages[3].text, /Bàn làm việc/);
    assert.ok(requests.every((request) => request.options.signal instanceof AbortSignal));
  });
});

test('Resend configuration fails closed and provider failures expose no response body', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'resend',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, () => {
    assert.throws(emailService.assertConfigured, (error) => (
      error.statusCode === 503 && error.code === 'EMAIL_SERVICE_UNAVAILABLE'
      && error.missing.includes('RESEND_API_KEY')
    ));
  });

  await withEnvironment({
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_test_key',
    MAIL_FROM: 'Góc Desk <verify@gocdesk.example>',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({ ok: false, text: async () => 'private provider response' });
    try {
      await assert.rejects(
        emailService.sendVerificationEmail({ email: 'member@example.test', fullName: 'Member', token: 'secret-token' }),
        (error) => error.code === 'RESEND_REQUEST_FAILED' && !error.message.includes('private provider response'),
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});

test('SMTP order confirmation keeps a stable Message-ID and never calls Resend', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_USER: 'mailer@example.test', SMTP_PASSWORD: 'smtp-test-password',
    MAIL_FROM: 'Góc Desk <mailer@example.test>',
    CLIENT_ORIGIN: 'https://gocdesk.example', NODE_ENV: 'production',
  }, async () => {
    const originalCreateTransport = nodemailer.createTransport;
    const originalFetch = global.fetch;
    let sent;
    nodemailer.createTransport = () => ({
      async sendMail(message) { sent = message; },
      close() {},
    });
    global.fetch = async () => { assert.fail('SMTP must not call the Resend API.'); };
    try {
      await emailService.sendOrderConfirmationEmail({
        email: 'member@example.test', fullName: 'Member', orderNumber: 'GD-100', totalAmount: '300000.00',
        items: [{ productName: 'Bàn', quantity: 1, lineTotal: '300000.00' }],
        idempotencyKey: 'gocdesk/order-confirmation/100',
      });
    } finally {
      nodemailer.createTransport = originalCreateTransport;
      global.fetch = originalFetch;
    }

    assert.equal(sent.messageId, '<gocdesk-order-GD-100@gocdesk.local>');
    assert.equal(Object.hasOwn(sent, 'idempotencyKey'), false);
    assert.match(sent.text, /GD-100/);
  });
});
