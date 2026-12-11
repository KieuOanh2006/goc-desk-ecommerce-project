const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');

process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';

const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createNewsletterAdminRouter, createNewsletterPublicRouter } = require('../src/modules/newsletter/newsletter.routes');
const { createNewsletterModel } = require('../src/modules/newsletter/newsletter.model');
const { createNewsletterService } = require('../src/modules/newsletter/newsletter.service');
const { createNewsletterRateLimiter } = require('../src/modules/newsletter/newsletter-rate-limit');
const { campaignSchema, subscribeSchema } = require('../src/modules/newsletter/newsletter.schemas');
const { hashToken } = require('../src/modules/auth/auth.security');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '7', role, accountStatus: 'active', emailVerifiedAt: '2026-12-01T00:00:00.000Z' } };
  return next();
}

test('newsletter rate limiter evicts least recently used IP buckets at its configured cap', () => {
  const limiter = createNewsletterRateLimiter({ maxRequests: 1, maxBuckets: 2, now: () => 1000 });
  const hit = (ip) => {
    let error;
    limiter({ ip }, { set() {} }, (value) => { error = value; });
    return error?.statusCode ?? 200;
  };

  assert.equal(hit('ip-a'), 200);
  assert.equal(hit('ip-b'), 200);
  assert.equal(hit('ip-a'), 429);
  assert.equal(hit('ip-c'), 200);
  assert.equal(hit('ip-b'), 200);
});

async function withApi(t, { publicService, adminService }, run) {
  const app = express();
  app.use(express.json());
  app.use('/api/newsletter', createNewsletterPublicRouter({ service: publicService }));
  app.use('/api/admin/newsletter', createNewsletterAdminRouter({ service: adminService, authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await run(`http://127.0.0.1:${server.address().port}`);
}

test('newsletter schemas require explicit consent and reject email subject header injection', () => {
  assert.deepEqual(subscribeSchema.parse({ email: '  CUSTOMER@Example.test ', consent: true }), {
    email: 'customer@example.test', consent: true,
  });
  assert.equal(subscribeSchema.safeParse({ email: 'customer@example.test', consent: false }).success, false);
  assert.equal(subscribeSchema.safeParse({ email: 'customer@example.test', consent: true, role: 'admin' }).success, false);
  assert.equal(campaignSchema.safeParse({ subject: 'Bản tin\r\nBcc: someone@example.test', body: 'Nội dung bản tin mẫu.' }).success, false);
});

test('new subscriptions store only a hash and return a confirmation link without exposing the token', async () => {
  let savedHash;
  let emailMessage;
  const service = createNewsletterService({
    model: {
      async subscribe(email, tokenHash) { savedHash = tokenHash; return { status: 'pending', shouldSend: true, subscriptionId: '22' }; },
    },
    mailer: { async sendNewsletterConfirmationEmail(message) { emailMessage = message; } },
    logger: { error() { assert.fail('Successful delivery must not log an error.'); } },
  });
  const result = await service.subscribe('customer@example.test');
  assert.match(emailMessage.token, /^[a-f0-9]{64}$/);
  assert.equal(savedHash, hashToken(emailMessage.token));
  assert.deepEqual(result, { status: 'pending', alreadySubscribed: false, throttled: false });
  assert.equal(JSON.stringify(result).includes(emailMessage.token), false);
});

test('campaign delivery never retries ambiguous email results and excludes recipients who unsubscribed before send', async () => {
  const sent = [];
  const marked = [];
  const logCodes = [];
  const model = {
    async getSummary() { return { subscribed: 3 }; },
    async beginCampaign() { return { campaign: { id: '5', subject: 'Tin mới', body: 'Nội dung gửi.' }, subscribers: [
      { id: '10', email: 'a@example.test' }, { id: '11', email: 'b@example.test' }, { id: '12', email: 'c@example.test' },
    ] }; },
    async prepareRecipient(id, subscriptionId, email, tokenHash) {
      assert.match(tokenHash, /^[a-f0-9]{64}$/);
      return subscriptionId !== '11';
    },
    async markRecipient(id, email, state, errorCode) { marked.push({ email, state, errorCode }); },
    async completeCampaign() { return { recipientCount: 3, sentCount: 1, uncertainCount: 1, skippedCount: 1, failedCount: 0, status: 'attention_required' }; },
  };
  const service = createNewsletterService({
    model,
    mailer: {
      assertConfigured() {},
      async sendNewsletterCampaignEmail(message) {
        sent.push(message);
        if (message.email === 'a@example.test') { const error = new Error('private socket detail'); error.code = 'SMTP_DISCONNECTED'; throw error; }
      },
    },
    logger: { error(_label, value) { logCodes.push(value.code); } },
  });
  const result = await service.sendCampaign('5');
  assert.equal(sent.length, 2);
  assert.deepEqual(marked.map((entry) => [entry.email, entry.state]), [
    ['a@example.test', 'uncertain'], ['c@example.test', 'sent'],
  ]);
  assert.deepEqual(logCodes, ['SMTP_DISCONNECTED']);
  assert.equal(JSON.stringify(result).includes('private socket detail'), false);
  assert.equal(result.uncertainCount, 1);
});

test('campaign recipient ceiling is checked against the transaction-locked subscriber snapshot', async () => {
  const statements = [];
  const subscribers = Array.from({ length: 51 }, (_, index) => ({ id: String(index + 1), email: `member${index + 1}@example.test` }));
  const connection = {
    async beginTransaction() { statements.push('BEGIN'); },
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.includes('FROM newsletter_campaigns')) return [[{ id: '5', subject: 'Tin mới', body: 'Nội dung', status: 'draft' }]];
      if (sql.includes('FROM newsletter_subscriptions')) return [subscribers];
      return [{ affectedRows: 1 }];
    },
    async commit() { statements.push('COMMIT'); },
    async rollback() { statements.push('ROLLBACK'); },
    release() { statements.push('RELEASE'); },
  };
  const model = createNewsletterModel({ getConnection: async () => connection });
  const result = await model.beginCampaign('5', { maxRecipients: 50 });
  assert.deepEqual(result, { error: 'CAMPAIGN_REQUIRES_QUEUE', recipientCount: 51 });
  assert.match(statements.find((item) => item.sql?.includes('FROM newsletter_subscriptions')).sql, /FOR UPDATE/);
  assert.equal(statements.some((item) => item.sql?.includes('INSERT INTO newsletter_campaign_recipients')), false);
  assert.equal(statements.some((item) => item.sql?.includes("SET status = 'sending'")), false);
  assert.equal(statements.includes('ROLLBACK'), true);
});

test('draft updates lock and recheck campaign status before changing saved content', async () => {
  let status = 'sending';
  const statements = [];
  const connection = {
    async beginTransaction() { statements.push('BEGIN'); },
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.includes('SELECT status FROM newsletter_campaigns')) return [[{ status }]];
      return [{ affectedRows: 0 }];
    },
    async commit() { statements.push('COMMIT'); },
    async rollback() { statements.push('ROLLBACK'); },
    release() { statements.push('RELEASE'); },
  };
  const model = createNewsletterModel({ getConnection: async () => connection });
  const rejected = await model.updateDraft('5', { subject: 'Sửa', body: 'Nội dung đã sửa.' });
  assert.deepEqual(rejected, { error: 'CAMPAIGN_NOT_DRAFT' });
  assert.match(statements.find((item) => item.sql?.includes('SELECT status FROM newsletter_campaigns')).sql, /FOR UPDATE/);
  assert.equal(statements.some((item) => item.sql?.startsWith('UPDATE newsletter_campaigns')), false);
  assert.equal(statements.includes('ROLLBACK'), true);

  status = 'draft';
  statements.length = 0;
  const saved = await model.updateDraft('5', { subject: 'Tin mới', body: 'Nội dung mới.' });
  assert.deepEqual(saved, { id: '5' });
  assert.equal(statements.some((item) => item.sql?.startsWith('UPDATE newsletter_campaigns')), true);
  assert.equal(statements.includes('COMMIT'), true);
});

test('service reports when a campaign needs an asynchronous email queue', async () => {
  let options;
  const service = createNewsletterService({
    model: { async beginCampaign(_id, receivedOptions) { options = receivedOptions; return { error: 'CAMPAIGN_REQUIRES_QUEUE', recipientCount: 51 }; } },
    mailer: { assertConfigured() {} },
  });
  await assert.rejects(service.sendCampaign('5'), {
    statusCode: 409, code: 'NEWSLETTER_CAMPAIGN_REQUIRES_QUEUE',
  });
  assert.deepEqual(options, { maxRecipients: 50 });
});

test('newsletter confirmation and unsubscribe require a deliberate POST and return generic token results', async (t) => {
  const calls = [];
  const publicService = {
    async subscribe(email) { calls.push(['subscribe', email]); return { status: 'pending' }; },
    async confirm(token) { calls.push(['confirm', token]); return { confirmed: token.startsWith('a') }; },
    async unsubscribe(token) { calls.push(['unsubscribe', token]); return { unsubscribed: token.startsWith('b') }; },
  };
  const adminService = { async getSummary() { return { subscribed: 1 }; } };
  await withApi(t, { publicService, adminService }, async (base) => {
    const headers = { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN };
    const noConsent = await fetch(`${base}/api/newsletter/subscribe`, { method: 'POST', headers, body: JSON.stringify({ email: 'a@example.test', consent: false }) });
    assert.equal(noConsent.status, 422);
    const blockedOrigin = await fetch(`${base}/api/newsletter/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://attacker.example' }, body: JSON.stringify({ email: 'a@example.test', consent: true }) });
    assert.equal(blockedOrigin.status, 403);
    const accepted = await fetch(`${base}/api/newsletter/subscribe`, { method: 'POST', headers, body: JSON.stringify({ email: 'a@example.test', consent: true }) });
    assert.equal(accepted.status, 202);
    const confirmed = await fetch(`${base}/api/newsletter/confirm`, { method: 'POST', headers, body: JSON.stringify({ token: 'a'.repeat(64) }) });
    assert.equal((await confirmed.json()).data.confirmed, true);
    const unsubscribed = await fetch(`${base}/api/newsletter/unsubscribe`, { method: 'POST', headers, body: JSON.stringify({ token: 'b'.repeat(64) }) });
    assert.equal((await unsubscribed.json()).data.unsubscribed, true);
    assert.deepEqual(calls.map(([action]) => action), ['subscribe', 'confirm', 'unsubscribe']);
  });
});

test('only Admin and content staff can view and edit newsletter campaigns', async (t) => {
  const calls = [];
  const adminService = {
    async getSummary() { return { subscribed: 4 }; },
    async listSubscriptions(query) { calls.push(['subscriptions', query]); return { items: [], meta: { page: 1, limit: 50, totalItems: 0, totalPages: 0 } }; },
    async listCampaigns() { return []; },
    async createCampaign(input, actorId) { calls.push(['create', input, actorId]); return { id: '8', ...input }; },
  };
  await withApi(t, { publicService: {}, adminService }, async (base) => {
    const denied = await fetch(`${base}/api/admin/newsletter/summary`, { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(denied.status, 403);
    const allowed = await fetch(`${base}/api/admin/newsletter/summary`, { headers: { 'x-test-role': 'product_content_staff' } });
    assert.equal(allowed.status, 200);
    const created = await fetch(`${base}/api/admin/newsletter/campaigns`, {
      method: 'POST', headers: { 'x-test-role': 'admin', 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ subject: '  Tin mới  ', body: 'Nội dung bản tin.' }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual(calls[0].slice(0, 2), ['create', { subject: 'Tin mới', body: 'Nội dung bản tin.' }]);
    assert.equal(calls[0][2], '7');
  });
});

test('pending subscription creation and recipient preparation use transactional token hashes', async () => {
  const statements = [];
  const connection = {
    async beginTransaction() { statements.push('BEGIN'); },
    async execute(sql, values) {
      statements.push([sql, values]);
      if (sql.includes('SELECT id, status')) return [[], []];
      if (sql.startsWith('INSERT INTO newsletter_subscriptions')) return [{ insertId: '22' }, []];
      if (sql.includes('SELECT status FROM newsletter_subscriptions')) return [[{ status: 'subscribed' }], []];
      return [{ affectedRows: 1 }, []];
    },
    async commit() { statements.push('COMMIT'); },
    async rollback() { statements.push('ROLLBACK'); },
    release() { statements.push('RELEASE'); },
  };
  const model = createNewsletterModel({ getConnection: async () => connection });
  const subscribed = await model.subscribe('person@example.test', 'a'.repeat(64));
  assert.deepEqual(subscribed, { status: 'pending', subscriptionId: '22', alreadySubscribed: false, shouldSend: true });
  const inserted = statements.find((item) => Array.isArray(item) && item[0].startsWith('INSERT INTO newsletter_subscriptions'));
  assert.match(inserted[0], /subscribed_at/);
  assert.equal(inserted[1][1], 'a'.repeat(64));
  const prepared = await model.prepareRecipient('5', '22', 'person@example.test', 'b'.repeat(64));
  assert.equal(prepared, true);
  assert.equal(statements.some((item) => Array.isArray(item) && item[0].startsWith('INSERT INTO newsletter_unsubscribe_tokens')), true);
  assert.equal(statements.at(-2), 'COMMIT');
});
