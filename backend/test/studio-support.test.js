const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const http = require('node:http');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';
const { createApiError, errorHandler, notFoundHandler } = require('../src/middlewares/error-handler');
const { createSavedSetupsRouter } = require('../src/modules/saved-setups/saved-setups.routes');
const { workspaceSchema } = require('../src/modules/saved-setups/saved-setups.schemas');
const { productReferences } = require('../src/modules/saved-setups/saved-setups.model');
const { createSupportChatModel } = require('../src/modules/support-chat/support-chat.model');
const { createSupportAdminRouter, createSupportMemberRouter } = require('../src/modules/support-chat/support-chat.routes');

function authenticate(req, res, next) {
  const role = req.get('x-test-role');
  if (!role) return next(createApiError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
  req.auth = { user: { id: '5', role, accountStatus: 'active', emailVerifiedAt: '2026-11-29T00:00:00.000Z' } };
  return next();
}

async function withApi(t, mount, callback) {
  const app = express(); app.use(express.json()); mount(app); app.use(notFoundHandler); app.use(errorHandler);
  const server = http.createServer(app); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return callback(`http://127.0.0.1:${server.address().port}`);
}

function validWorkspace() {
  const scene = {
    version: 2, deskColor: 'oak', cabinetColor: 'oak', present: ['desk', 'cabinet', 'bed', 'chair', 'rug', 'plant'],
    furniture: Object.fromEntries(['desk', 'cabinet', 'bed', 'chair', 'rug', 'plant'].map((key) => [key, { x: 0, z: 0, rotation: 0 }])),
    products: { 'ban:10': { x: 0.1, z: 0.2, surface: 'desk', rotation: 0 } },
  };
  return { version: 2, activeSceneId: 'bedroom', scenes: { bedroom: scene, window: scene, balcony: scene } };
}

test('saved Studio workspaces validate shape and map every configured variant reference', () => {
  const workspace = validWorkspace();
  assert.equal(workspaceSchema.safeParse(workspace).success, true);
  assert.deepEqual(productReferences(workspace), [{ slug: 'ban', variantId: '10' }]);
  const invalid = structuredClone(workspace); invalid.scenes.bedroom.products['ban:10'].x = 99;
  assert.equal(workspaceSchema.safeParse(invalid).success, false);
});

test('saved setup API requires a verified member session and validates writes', async (t) => {
  const model = {
    list: async () => [{ id: '8', name: 'Góc bàn', sceneId: 'bedroom' }],
    create: async (_userId, input) => ({ id: '8', name: input.name }),
    find: async () => null, update: async () => null, remove: async () => null,
  };
  await withApi(t, (app) => app.use('/api/studio/setups', createSavedSetupsRouter({ model, authenticate })), async (base) => {
    assert.equal((await fetch(base + '/api/studio/setups')).status, 401);
    const staff = await fetch(base + '/api/studio/setups', { headers: { 'x-test-role': 'order_support_staff' } });
    assert.equal(staff.status, 403);
    const ok = await fetch(base + '/api/studio/setups', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ name: 'Góc bàn', workspace: validWorkspace() }),
    });
    assert.equal(ok.status, 201);
    const invalid = await fetch(base + '/api/studio/setups', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ name: 'Góc bàn', workspace: { ...validWorkspace(), activeSceneId: 'unknown' } }),
    });
    assert.equal(invalid.status, 422);
  });
});

test('support conversation and first message are committed together; closed threads reject replies', async () => {
  const events = [];
  let conversationStatus = 'closed';
  let idempotentReplay = false;
  const connection = {
    beginTransaction: async () => events.push('begin'), commit: async () => events.push('commit'),
    rollback: async () => events.push('rollback'), release: () => events.push('release'),
    execute: async (sql) => {
      if (sql.includes('SELECT id FROM users')) return [[{ id: '5' }]];
      if (sql.includes('SELECT id, subject, order_id, status FROM support_conversations')) {
        return idempotentReplay ? [[{ id: '21', subject: 'Order support', order_id: null, status: 'closed' }]] : [[]];
      }
      if (sql.includes('INSERT INTO support_conversations')) return [{ insertId: 21 }];
      if (sql.includes('INSERT INTO support_messages')) { events.push('message'); return [{ insertId: 22, affectedRows: 1 }]; }
      if (sql.includes('UPDATE support_conversations SET last_read_member_message_id')) return [{ affectedRows: 1 }];
      if (sql.includes('SELECT id, user_id, status FROM support_conversations')) return [[{ id: '21', user_id: '5', status: conversationStatus }]];
      if (sql.includes('SELECT id FROM support_messages WHERE')) return [[]];
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const model = createSupportChatModel({ getConnection: async () => connection });
  const idempotencyKey = 'c23d5a9f-9d6f-4fc6-ae6b-19bb7c02a98d';
  const created = await model.createConversation('5', { subject: 'Đơn hàng', body: 'Nhờ kiểm tra giúp tôi.', idempotencyKey });
  assert.deepEqual(created, { id: '21', subject: 'Đơn hàng', status: 'open', orderId: null });
  assert.deepEqual(events, ['begin', 'message', 'commit', 'release']);
  idempotentReplay = true;
  events.length = 0;
  const replay = await model.createConversation('5', { subject: 'Đơn hàng', body: 'Nhờ kiểm tra giúp tôi.', idempotencyKey });
  assert.equal(replay.status, 'closed');
  assert.equal(replay.replayed, true);
  assert.deepEqual(events, ['begin', 'commit', 'release']);
  events.length = 0;
  const rejected = await model.addMessage('21', '5', 'Thêm thông tin', { ownerUserId: '5', idempotencyKey: '33333333-3333-4333-8333-333333333333' });
  assert.equal(rejected.error, 'SUPPORT_CONVERSATION_CLOSED');
  assert.deepEqual(events, ['begin', 'rollback', 'release']);
});

test('member and support-staff chat routes enforce role boundaries and trusted writes', async (t) => {
  const calls = [];
  const model = {
    listMine: async () => [], createConversation: async (userId, input) => ({ id: '21', ...input }),
    findMessages: async (id, owner) => ({ conversation: { id, subject: 'Hỗ trợ', status: 'open' }, messages: [], owner }),
    addMessage: async (...args) => { calls.push(args); return { conversationId: String(args[0]) }; },
    listAdmin: async () => [], updateStatus: async (id, status) => ({ id, status }),
  };
  await withApi(t, (app) => {
    app.use('/api/support', createSupportMemberRouter({ model, authenticate }));
    app.use('/api/admin/support', createSupportAdminRouter({ model, authenticate }));
  }, async (base) => {
    assert.equal((await fetch(base + '/api/admin/support/conversations', { headers: { 'x-test-role': 'member' } })).status, 403);
    const created = await fetch(base + '/api/support/conversations', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'member', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ subject: 'Đơn hàng', body: 'Tôi cần hỗ trợ.', idempotencyKey: 'd1fb14f5-e139-49cc-8c2c-5c3856d66108' }),
    });
    assert.equal(created.status, 201);
    const reply = await fetch(base + '/api/admin/support/conversations/21/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-test-role': 'order_support_staff', origin: process.env.CLIENT_ORIGIN },
      body: JSON.stringify({ body: 'Nhân viên đang kiểm tra.', idempotencyKey: '5a9dfb35-e764-4655-9dcc-27bdf61d2f42' }),
    });
    assert.equal(reply.status, 201);
    assert.deepEqual(calls, [['21', '5', 'Nhân viên đang kiểm tra.', { staff: true, idempotencyKey: '5a9dfb35-e764-4655-9dcc-27bdf61d2f42' }]]);
  });
});
