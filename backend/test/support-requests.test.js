const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const {
  createAdminSupportRequestsRouter,
  createPublicSupportRequestsRouter,
} = require('../src/modules/support-requests/support-requests.routes');
const { createSupportRequestSchema } = require('../src/modules/support-requests/support-requests.schemas');
const { createSupportRequestsModel } = require('../src/modules/support-requests/support-requests.model');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '7', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, callback) {
  const app = express();
  app.use(express.json());
  app.use('/api/support/requests', createPublicSupportRequestsRouter({ model: callback.publicModel }));
  app.use('/api/admin/support-requests', createAdminSupportRequestsRouter({ model: callback.adminModel, authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback.run(`http://127.0.0.1:${server.address().port}`);
}

const validRequest = {
  contactName: 'Nguyễn An', contactEmail: 'AN@example.com', contactPhone: '0900000000',
  reference: 'SN-1234', message: 'Thiết bị cần được kiểm tra bảo hành.', privacyConsent: true,
  idempotencyKey: 'e9e77d23-4d88-46c0-bf37-772608a83f05',
};

test('warranty support request validation requires contact data, a clear message, consent, and an idempotency key', () => {
  const parsed = createSupportRequestSchema.safeParse(validRequest);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.contactEmail, 'an@example.com');
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, privacyConsent: false }).success, false);
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, message: 'help' }).success, false);
  assert.equal(createSupportRequestSchema.safeParse({ ...validRequest, idempotencyKey: 'invalid' }).success, false);
});

test('request creation stores an explicit privacy timestamp, issues one reference, and replays safely', async () => {
  const queries = [];
  let record = null;
  const database = {
    async execute(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('SELECT CAST(id AS CHAR) AS id, reference_code, request_fingerprint')) {
        return [[record ? { id: '31', reference_code: record.referenceCode, request_fingerprint: record.fingerprint } : undefined].filter(Boolean)];
      }
      if (sql.includes('INSERT INTO support_requests')) {
        record = { referenceCode: params[3], productReference: params[4], fingerprint: params[6] };
        return [{ insertId: 31 }];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const model = createSupportRequestsModel(database, { makeReferenceCode: () => 'GDW-0123456789AB' });
  const normalizedRequest = createSupportRequestSchema.parse(validRequest);
  const created = await model.create(normalizedRequest);
  assert.deepEqual(created, { id: '31', referenceCode: 'GDW-0123456789AB' });
  assert.match(queries[1].sql, /privacy_consent_at/);
  assert.match(queries[1].sql, /CURRENT_TIMESTAMP/);
  assert.equal(queries[1].params[1], 'an@example.com');
  assert.equal(queries[1].params[3], 'GDW-0123456789AB');
  assert.equal(queries[1].params[4], 'SN-1234');
  assert.deepEqual(await model.create(normalizedRequest), { id: '31', referenceCode: 'GDW-0123456789AB', replayed: true });
  assert.deepEqual(await model.create({ ...normalizedRequest, message: 'Nội dung gửi lại đã đổi.' }), { error: 'IDEMPOTENCY_KEY_REUSED' });
  assert.equal(queries.filter(({ sql }) => sql.includes('INSERT INTO support_requests')).length, 1);
});

test('public submissions require the trusted site origin and admin support routes enforce staff access', async (t) => {
  const calls = [];
  const support = {
    publicModel: { create: async (input) => { calls.push(input); return { id: '31', referenceCode: 'GDW-0123456789AB' }; } },
    adminModel: {
      listAdmin: async (query) => ({ requests: [], meta: { ...query, totalItems: 0, totalPages: 0 } }),
      updateAdmin: async (id, actorId, changes) => ({ id, actorId, ...changes }),
    },
    run: async (base) => {
      const untrusted = await fetch(base + '/api/support/requests', {
        method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://attacker.example' }, body: JSON.stringify(validRequest),
      });
      assert.equal(untrusted.status, 403);
      const missingConsent = await fetch(base + '/api/support/requests', {
        method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN }, body: JSON.stringify({ ...validRequest, privacyConsent: false }),
      });
      assert.equal(missingConsent.status, 422);
      const created = await fetch(base + '/api/support/requests', {
        method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.CLIENT_ORIGIN }, body: JSON.stringify(validRequest),
      });
      assert.equal(created.status, 201);
      assert.equal((await created.json()).data.request.referenceCode, 'GDW-0123456789AB');
      assert.equal(calls.length, 1);

      const forbidden = await fetch(base + '/api/admin/support-requests', { headers: { 'x-test-role': 'member' } });
      assert.equal(forbidden.status, 403);
      const allowed = await fetch(base + '/api/admin/support-requests?status=open&page=2&limit=10', { headers: { 'x-test-role': 'order_support_staff' } });
      assert.equal(allowed.status, 200);
      assert.deepEqual((await allowed.json()).data.meta, { status: 'open', page: 2, limit: 10, totalItems: 0, totalPages: 0 });
      const updated = await fetch(base + '/api/admin/support-requests/31', {
        method: 'PATCH', headers: { 'content-type': 'application/json', 'x-test-role': 'order_support_staff', origin: process.env.CLIENT_ORIGIN },
        body: JSON.stringify({ status: 'in_progress', adminResponse: 'Đã tiếp nhận thông tin.' }),
      });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).data.request.actorId, '7');
    },
  };
  await withApi(t, support);
});

test('admin assignment accepts active support staff only and applies updates with bound SQL', async () => {
  const statements = [];
  const database = {
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.startsWith('SELECT id FROM support_requests')) return [[{ id: '31' }]];
      if (sql.includes('SELECT id FROM users')) return [[{ id: params[0] }]];
      if (sql.startsWith('UPDATE support_requests')) return [{ affectedRows: 1 }];
      if (sql.startsWith('SELECT CAST(id AS CHAR) AS id, status')) return [[{ id: '31', status: 'in_progress', adminResponse: 'Đã nhận', assignedToUserId: '7' }]];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const model = createSupportRequestsModel(database);
  const result = await model.updateAdmin('31', '7', { status: 'in_progress', adminResponse: 'Đã nhận', assignedToUserId: '8' });
  assert.equal(result.status, 'in_progress');
  const update = statements.find(({ sql }) => sql.startsWith('UPDATE support_requests'));
  assert.match(update.sql, /status = \?/);
  assert.match(update.sql, /admin_response = \?/);
  assert.deepEqual(update.params.slice(-2), ['8', '31']);
  assert.equal(statements.some(({ sql }) => /UPDATE.*\+/.test(sql)), false);
});
