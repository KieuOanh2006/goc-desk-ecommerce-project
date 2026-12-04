const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';

const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createGuestSupportAdminRouter, createGuestSupportRouter } = require('../src/modules/support-chat/guest-chat.routes');
const { createGuestChatStore } = require('../src/modules/support-chat/guest-chat.store');

function authenticate(req, _res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '12', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z', email: `${role}@example.test`, fullName: role === 'admin' ? 'Admin' : 'Nhân viên hỗ trợ' } };
  return next();
}

async function withApi(t, store, callback) {
  const app = express(); app.use(express.json());
  app.use('/api/support/live', createGuestSupportRouter({ store }));
  app.use('/api/admin/support/live', createGuestSupportAdminRouter({ store, authenticate }));
  app.use(notFoundHandler); app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback(`http://127.0.0.1:${server.address().port}`);
}

const trustedWrite = { origin: process.env.CLIENT_ORIGIN, 'content-type': 'application/json' };
const firstKey = 'b8f8c7df-d6e6-43f8-9b35-9da9c31d1804';
const secondKey = 'a4f473c5-9f27-44bc-a44a-49d87b1ac934';

test('guest chat keeps an expiring token-protected conversation in memory', () => {
  let now = 10_000;
  const store = createGuestChatStore({ now: () => now, ttlMs: 2_000, startSweeper: false, maxMessages: 3 });
  const created = store.create({ displayName: 'Minh Anh', subject: 'Hỏi sản phẩm', body: 'Cho mình hỏi kích thước?', ip: '127.0.0.1', idempotencyKey: firstKey });
  assert.equal(created.session.status, 'open');
  assert.equal(store.get(created.session.id, 'token-khong-dung'), null);
  assert.equal(store.get(created.session.id, created.token).messages.length, 1);
  const replay = store.create({ displayName: 'Minh Anh', subject: 'Hỏi sản phẩm', body: 'Cho mình hỏi kích thước?', ip: '127.0.0.1', idempotencyKey: firstKey });
  assert.equal(replay.replayed, true);
  assert.equal(replay.session.id, created.session.id);
  assert.notEqual(replay.token, created.token);
  assert.equal(store.get(created.session.id, created.token), null);
  assert.equal(store.get(created.session.id, replay.token).messages.length, 1);
  assert.equal(store.addGuestMessage(created.session.id, replay.token, 'Còn màu khác không?', secondKey).replayed, false);
  assert.equal(store.heartbeat(created.session.id, replay.token).id, created.session.id);
  now += 1_000;
  assert.ok(store.get(created.session.id, replay.token));
  now += 2_001;
  assert.equal(store.get(created.session.id, replay.token), null);
  assert.equal(store.listAdmin().length, 0);
});

test('guest chat bounds aggregate message memory and releases it when sessions expire', () => {
  let now = 10_000;
  const store = createGuestChatStore({ now: () => now, ttlMs: 2_000, startSweeper: false, maxTotalMessageBytes: 4 });
  const first = store.create({ displayName: 'Guest', subject: 'Question', body: 'abcd', ip: 'first', idempotencyKey: firstKey });
  assert.ok(first.token);
  const full = store.create({ displayName: 'Guest', subject: 'Question', body: 'x', ip: 'second', idempotencyKey: secondKey });
  assert.equal(full.error, 'GUEST_CHAT_CAPACITY');
  now += 2_001;
  store.sweep();
  const afterExpiry = store.create({ displayName: 'Guest', subject: 'Question', body: 'x', ip: 'second', idempotencyKey: secondKey });
  assert.ok(afterExpiry.token);
});

test('guest and order-support staff can exchange messages, while unrelated roles and tokens are denied', async (t) => {
  const store = createGuestChatStore({ startSweeper: false });
  await withApi(t, store, async (base) => {
    const deniedWrite = await fetch(base + '/api/support/live/sessions', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Khách', subject: 'Hỏi hàng', body: 'Cần tư vấn.', idempotencyKey: firstKey }),
    });
    assert.equal(deniedWrite.status, 403);

    const createdResponse = await fetch(base + '/api/support/live/sessions', {
      method: 'POST', headers: trustedWrite,
      body: JSON.stringify({ displayName: 'Khách xem hàng', subject: 'Tư vấn sản phẩm', body: 'Mẫu này còn hàng không?', idempotencyKey: firstKey }),
    });
    assert.equal(createdResponse.status, 201);
    const { session, token } = (await createdResponse.json()).data;
    assert.equal((await fetch(base + '/api/admin/support/live/sessions')).status, 401);
    assert.equal((await fetch(base + '/api/admin/support/live/sessions', { headers: { 'x-test-role': 'product_content_staff' } })).status, 403);

    const wrongToken = await fetch(`${base}/api/support/live/sessions/${session.id}`, { headers: { 'x-chat-token': 'invalid' } });
    assert.equal(wrongToken.status, 404);
    const staffList = await fetch(base + '/api/admin/support/live/sessions?status=open', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(staffList.status, 200);
    assert.equal((await staffList.json()).data.conversations[0].displayName, 'Khách xem hàng');

    const reply = await fetch(`${base}/api/admin/support/live/sessions/${session.id}/messages`, {
      method: 'POST', headers: { ...trustedWrite, 'x-test-role': 'order_support_staff' },
      body: JSON.stringify({ body: 'Bên em đang kiểm tra tồn kho.', idempotencyKey: secondKey }),
    });
    assert.equal(reply.status, 201);
    const thread = await fetch(`${base}/api/support/live/sessions/${session.id}`, { headers: { 'x-chat-token': token } });
    assert.equal(thread.status, 200);
    const messages = (await thread.json()).data.messages;
    assert.equal(messages.length, 2);
    assert.equal(messages[1].senderRole, 'staff');
    assert.equal(messages[1].senderName, 'Nhân viên hỗ trợ');

    const close = await fetch(`${base}/api/admin/support/live/sessions/${session.id}`, {
      method: 'PATCH', headers: { ...trustedWrite, 'x-test-role': 'admin' }, body: JSON.stringify({ status: 'closed' }),
    });
    assert.equal(close.status, 200);
    const lateMessage = await fetch(`${base}/api/support/live/sessions/${session.id}/messages`, {
      method: 'POST', headers: { ...trustedWrite, 'x-chat-token': token },
      body: JSON.stringify({ body: 'Mình bổ sung thông tin.', idempotencyKey: 'f650041e-6cd9-47ce-9365-f482ad139046' }),
    });
    assert.equal(lateMessage.status, 409);
  });
});
