const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { isPublicRegistrationEnabled } = require('../src/modules/auth/registration-policy');

test('registration defaults to enabled and only explicit false disables it', (t) => {
  const previous = process.env.PUBLIC_REGISTRATION_ENABLED;
  t.after(() => {
    if (previous === undefined) delete process.env.PUBLIC_REGISTRATION_ENABLED;
    else process.env.PUBLIC_REGISTRATION_ENABLED = previous;
  });
  delete process.env.PUBLIC_REGISTRATION_ENABLED;
  assert.equal(isPublicRegistrationEnabled(), true);
  for (const value of ['', 'true', '1']) {
    process.env.PUBLIC_REGISTRATION_ENABLED = value;
    assert.equal(isPublicRegistrationEnabled(), true);
  }
  for (const value of ['false', ' FALSE ']) {
    process.env.PUBLIC_REGISTRATION_ENABLED = value;
    assert.equal(isPublicRegistrationEnabled(), false);
  }
});

test('public auth config and disabled registration routes require no database or email operations', async (t) => {
  const previous = { registration: process.env.PUBLIC_REGISTRATION_ENABLED, origin: process.env.CLIENT_ORIGIN };
  process.env.PUBLIC_REGISTRATION_ENABLED = 'false';
  process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5500';
  const pool = require('../src/config/database');
  const mailer = require('../src/modules/auth/email.service');
  const databaseExecute = t.mock.method(pool, 'execute', () => { throw new Error('Unexpected database access'); });
  const databaseQuery = t.mock.method(pool, 'query', () => { throw new Error('Unexpected database access'); });
  const databaseConnection = t.mock.method(pool, 'getConnection', () => { throw new Error('Unexpected transaction'); });
  const mailConfiguration = t.mock.method(mailer, 'assertConfigured', () => { throw new Error('Unexpected email setup'); });
  const sendEmail = t.mock.method(mailer, 'sendVerificationEmail', () => { throw new Error('Unexpected email delivery'); });
  const app = express();
  app.use(express.json());
  app.use('/api/auth', require('../src/modules/auth/auth.routes'));
  app.use(require('../src/middlewares/error-handler').errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    for (const [key, value] of [['PUBLIC_REGISTRATION_ENABLED', previous.registration], ['CLIENT_ORIGIN', previous.origin]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  const config = await fetch(`${base}/config`);
  assert.equal(config.status, 200);
  assert.equal(config.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await config.json(), { success: true, data: { registrationEnabled: false } });
  const post = (path, body) => fetch(`${base}/${path}`, {
    method: 'POST', headers: { origin: process.env.CLIENT_ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  for (const [path, body] of [
    ['register', { name: 'Member Test', email: 'member@example.test', phone: '+84912345678', password: 'password123' }],
    ['verify-email/resend', { email: 'member@example.test' }],
    ['register', {}], ['verify-email/resend', {}],
  ]) {
    const response = await post(path, body);
    assert.equal(response.status, 503, path);
    const payload = await response.json();
    assert.equal(payload.error.code, 'PUBLIC_REGISTRATION_DISABLED');
    assert.match(payload.message, /Tài khoản đã có vẫn có thể đăng nhập/);
  }
  for (const path of ['login', 'accept-invitation', 'verify-email']) {
    assert.equal((await post(path, {})).status, 422, `${path} keeps its existing validation`);
  }
  delete process.env.PUBLIC_REGISTRATION_ENABLED;
  assert.deepEqual(await (await fetch(`${base}/config`)).json(), { success: true, data: { registrationEnabled: true } });
  for (const path of ['register', 'verify-email/resend']) {
    assert.equal((await post(path, {})).status, 422, `${path} remains available by default`);
  }
  for (const mock of [databaseExecute, databaseQuery, databaseConnection, mailConfiguration, sendEmail]) {
    assert.equal(mock.mock.callCount(), 0);
  }
});
