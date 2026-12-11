process.env.EMAIL_PROVIDER = 'smtp';
delete process.env.RESEND_API_KEY;

const assert = require('node:assert/strict');
const test = require('node:test');
const emailService = require('../src/modules/auth/email.service');
const nodemailer = require('nodemailer');
const { google } = require('googleapis');

const EMAIL_VARIABLES = [
  'EMAIL_PROVIDER', 'RESEND_API_KEY', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN',
  'GMAIL_SENDER_EMAIL', 'EMAIL_TEST_TO', 'MAIL_FROM', 'CLIENT_ORIGIN', 'EMAIL_VERIFICATION_URL', 'NODE_ENV',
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

function decodeQuotedPrintableBody(mimeMessage) {
  const bodyStart = mimeMessage.indexOf('\n\n');
  return mimeMessage.slice(bodyStart + 2)
    .replace(/=\r?\n/g, '')
    .replace(/=([a-f0-9]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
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

test('Gmail API configuration requires OAuth credentials and a matching sender mailbox', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'gmail_api',
    GMAIL_CLIENT_ID: 'client-id',
    GMAIL_CLIENT_SECRET: 'client-secret',
    GMAIL_REFRESH_TOKEN: 'refresh-token',
    GMAIL_SENDER_EMAIL: 'sender@gmail.com',
    MAIL_FROM: 'Góc Desk <sender@gmail.com>',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, () => {
    const config = emailService.getMailConfiguration();
    assert.equal(config.provider, 'gmail_api');
    assert.equal(config.senderEmail, 'sender@gmail.com');
    assert.equal(config.from, 'Góc Desk <sender@gmail.com>');
    assert.equal(emailService.GMAIL_SEND_SCOPE, 'https://www.googleapis.com/auth/gmail.send');
  });

  await withEnvironment({
    EMAIL_PROVIDER: 'gmail_api',
    GMAIL_CLIENT_ID: 'client-id',
    GMAIL_CLIENT_SECRET: 'client-secret',
    GMAIL_REFRESH_TOKEN: 'refresh-token',
    GMAIL_SENDER_EMAIL: 'sender@gmail.com',
    MAIL_FROM: 'Góc Desk <someone-else@gmail.com>',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, () => {
    assert.throws(emailService.assertConfigured, (error) => (
      error.statusCode === 503 && error.code === 'EMAIL_SERVICE_UNAVAILABLE'
      && error.missing.some((entry) => entry.includes('GMAIL_SENDER_EMAIL and MAIL_FROM'))
    ));
  });
});

test('disabled email provider fails closed without falling through to SMTP', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'disabled',
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'mailer@example.test',
    SMTP_PASSWORD: 'smtp-test-password',
    MAIL_FROM: 'mailer@example.test',
  }, () => {
    assert.equal(emailService.getEmailProvider(), 'disabled');
    assert.throws(emailService.assertConfigured, (error) => (
      error.statusCode === 503 && error.code === 'EMAIL_SERVICE_UNAVAILABLE'
      && error.missing.includes('EMAIL_PROVIDER is disabled')
    ));
  });
});

test('Gmail API sends transactional email as base64url MIME with the send-only OAuth client', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'gmail_api',
    GMAIL_CLIENT_ID: 'client-id',
    GMAIL_CLIENT_SECRET: 'client-secret',
    GMAIL_REFRESH_TOKEN: 'refresh-token',
    GMAIL_SENDER_EMAIL: 'sender@gmail.com',
    MAIL_FROM: 'Góc Desk <sender@gmail.com>',
    CLIENT_ORIGIN: 'https://gocdesk.example',
    NODE_ENV: 'production',
  }, async () => {
    const originalGmail = google.gmail;
    const originalFetch = global.fetch;
    const requests = [];
    const authClients = [];
    google.gmail = ({ auth }) => {
      authClients.push(auth);
      return {
        users: {
          messages: {
            async send(parameters, options) {
              requests.push({ parameters, options, auth });
              return { data: { id: `message-${requests.length}` } };
            },
          },
        },
      };
    };
    global.fetch = async () => { assert.fail('Gmail API provider must not use Resend.'); };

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
      google.gmail = originalGmail;
      global.fetch = originalFetch;
    }

    assert.equal(requests.length, 4);
    assert.equal(authClients.length, 1);
    assert.ok(requests.every((request) => request.auth === authClients[0]));
    assert.equal(authClients[0].transporter.defaults.timeout, 10000);
    for (const request of requests) {
      assert.equal(request.parameters.userId, 'me');
      assert.equal(request.options.timeout, 10000);
      assert.equal(request.auth.credentials.refresh_token, 'refresh-token');
      assert.match(request.parameters.requestBody.raw, /^[A-Za-z0-9_-]+$/);
    }
    const mimeMessages = requests.map((request) => Buffer.from(request.parameters.requestBody.raw, 'base64url').toString('utf8'));
    const bodies = mimeMessages.map(decodeQuotedPrintableBody);
    assert.match(mimeMessages[0], /To: member@example\.test/);
    assert.match(bodies[0], /\?token=verify-token/);
    assert.match(bodies[1], /\?invitation=invite-token/);
    assert.match(bodies[2], /\?resetPassword=reset-token/);
    assert.match(bodies[3], /250000\.00 VND/);
  });
});

test('Gmail API maps revoked, quota and timeout failures without exposing provider details', async () => {
  const failures = [
    {
      refreshToken: 'private-forbidden-token',
      cause: Object.assign(new Error('private provider response with token'), {
        code: 403,
        response: { status: 403, data: { error: 'private response' } },
      }),
      expectedCode: 'GMAIL_API_AUTH_FAILED',
    },
    {
      refreshToken: 'private-invalid-grant-token',
      cause: Object.assign(new Error('private OAuth refresh response'), {
        code: 400,
        response: { status: 400, data: { error: 'invalid_grant' } },
      }),
      expectedCode: 'GMAIL_API_AUTH_FAILED',
    },
    {
      refreshToken: 'private-rate-limit-token',
      cause: Object.assign(new Error('private quota response'), {
        code: 429,
        response: { status: 429, data: { error: 'quota details' } },
      }),
      expectedCode: 'GMAIL_API_RATE_LIMITED',
    },
    {
      refreshToken: 'private-timeout-token',
      cause: Object.assign(new Error('private network response'), { code: 'ETIMEDOUT' }),
      expectedCode: 'GMAIL_API_SEND_FAILED',
    },
  ];

  for (const failure of failures) {
    await withEnvironment({
      EMAIL_PROVIDER: 'gmail_api',
      GMAIL_CLIENT_ID: 'client-id',
      GMAIL_CLIENT_SECRET: 'client-secret',
      GMAIL_REFRESH_TOKEN: failure.refreshToken,
      GMAIL_SENDER_EMAIL: 'sender@gmail.com',
      MAIL_FROM: 'Góc Desk <sender@gmail.com>',
      CLIENT_ORIGIN: 'https://gocdesk.example',
      NODE_ENV: 'production',
    }, async () => {
      const originalGmail = google.gmail;
      google.gmail = () => ({ users: { messages: { send: async () => { throw failure.cause; } } } });
      try {
        await assert.rejects(
          emailService.sendVerificationEmail({ email: 'member@example.test', fullName: 'Member', token: 'one-time-token' }),
          (error) => error.code === failure.expectedCode
            && !error.message.includes('private provider response')
            && !error.message.includes('one-time-token')
            && !error.message.includes(failure.refreshToken),
        );
      } finally {
        google.gmail = originalGmail;
      }
    });
  }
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
    assert.ok(messages.every((message) => message.subject.startsWith('[Góc Desk]')));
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

test('newsletter confirmation and campaign emails use the configured Góc Desk sender and include confirmation or unsubscribe links', async () => {
  await withEnvironment({
    EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_USER: 'mailer@example.test', SMTP_PASSWORD: 'smtp-test-password',
    MAIL_FROM: 'Góc Desk <mailer@example.test>',
    CLIENT_ORIGIN: 'https://gocdesk.example', NODE_ENV: 'production',
  }, async () => {
    const originalCreateTransport = nodemailer.createTransport;
    const sent = [];
    nodemailer.createTransport = () => ({ async sendMail(message) { sent.push(message); }, close() {} });
    try {
      await emailService.sendNewsletterConfirmationEmail({ email: 'member@example.test', token: 'a'.repeat(64) });
      await emailService.sendNewsletterCampaignEmail({
        email: 'member@example.test', subject: 'Ý tưởng cho góc học tập', body: 'Một vài gợi ý mới.', unsubscribeToken: 'b'.repeat(64),
      });
    } finally { nodemailer.createTransport = originalCreateTransport; }
    assert.match(sent[0].subject, /^\[Góc Desk\]/);
    assert.equal(sent[0].text.includes(`newsletter-preferences.html?confirm=${'a'.repeat(64)}`), true);
    assert.match(sent[1].subject, /Ý tưởng cho góc học tập/);
    assert.equal(sent[1].text.includes(`newsletter-preferences.html?unsubscribe=${'b'.repeat(64)}`), true);
    assert.equal(sent[1].to, 'member@example.test');
  });
});
