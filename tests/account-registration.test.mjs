import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

class Element {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.events = {};
    this.attributes = {};
    this.children = [];
    this.disabled = false;
    this.hidden = false;
    this.value = '';
    this.classList = { toggle() {}, remove() {} };
  }
  addEventListener(name, handler) { this.events[name] = handler; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute() {}
  hasAttribute() { return false; }
  setCustomValidity() {}
  reportValidity() { return true; }
  reset() {}
  closest() { return null; }
  prepend(child) { this.children.unshift(child); }
  querySelector() { return this.submit || null; }
  querySelectorAll() { return this.controls || []; }
  async fire(name) { await this.events[name]?.({ preventDefault() {}, currentTarget: this }); }
}

async function accountPage(config, { writeResponse, loginResponse } = {}) {
  const nodes = Object.fromEntries([
    'account-auth', 'account-dashboard', 'login-form', 'login-status', 'remember-login', 'register-form', 'register-phone', 'register-name', 'register-email',
    'register-password', 'register-confirm', 'register-status', 'resend-verification-form', 'resend-verification-status',
    'admin-login-form', 'admin-login-status',
  ].map((id) => [id, new Element()]));
  nodes['login-form'].submit = new Element();
  nodes['login-form'].elements = { identity: new Element(), password: new Element() };
  nodes['login-form'].elements.identity.value = 'admin@example.com';
  nodes['login-form'].elements.password.value = 'demo-password';
  nodes['remember-login'].checked = false;
  nodes['register-phone'].value = '912345678';
  nodes['register-name'].value = 'Member Test';
  nodes['register-email'].value = 'member@example.test';
  nodes['register-password'].value = nodes['register-confirm'].value = 'password123';
  for (const id of ['register-form', 'resend-verification-form', 'admin-login-form']) {
    nodes[id].submit = new Element();
    nodes[id].controls = [new Element(), nodes[id].submit];
    nodes[id].elements = { email: nodes['register-email'], identity: nodes['register-email'], password: new Element() };
  }
  const registerTab = new Element({ authTab: 'register' });
  const registerPanel = new Element({ authPanel: 'register' });
  const adminPanel = new Element({ authPanel: 'admin' });
  const document = {
    getElementById(id) { return nodes[id] || registerPanel.children.find((child) => child.id === id) || null; },
    querySelector(selector) { return selector === '[data-auth-panel="register"]' ? registerPanel : null; },
    querySelectorAll(selector) {
      if (selector === '[data-auth-tab]') return [registerTab];
      if (selector === '[data-auth-panel]') return [registerPanel, adminPanel];
      return [];
    },
    createElement() { return new Element(); },
    addEventListener() {},
  };
  const requests = [];
  const window = {
    location: { hash: '#register', href: 'https://example.test/account.html#register' },
    addEventListener() {}, setInterval() {},
    GDAdminAuth: { homeFor() { return null; } },
    GocDeskApi: {
      url(path) { return path; },
      async json(response) { return response.payload; },
      async request(path, options) {
        requests.push({ path, options });
        if (path === 'auth/config') {
          if (config instanceof Error) throw config;
          return { ok: true, payload: { data: { registrationEnabled: await config } } };
        }
        if (path === 'auth/me') return { status: 401, payload: {} };
        if (path === 'auth/login' && loginResponse) return loginResponse;
        if (writeResponse) return writeResponse;
        return { ok: false, payload: {
          message: 'Đăng ký tạm thời chưa khả dụng.', error: { code: 'PUBLIC_REGISTRATION_DISABLED' },
        } };
      },
    },
  };
  vm.runInNewContext(await readFile(new URL('../js/account.js', import.meta.url), 'utf8'), { document, window, URL, URLSearchParams });
  await new Promise((resolve) => setImmediate(resolve));
  return { nodes, document, registerTab, requests };
}

test('disabled registration config disables both forms, preserves the notice across tabs and allows staff login', async () => {
  const page = await accountPage(false);
  for (const id of ['register-form', 'resend-verification-form']) {
    assert.ok(page.nodes[id].controls.every((control) => control.disabled));
    await page.nodes[id].fire('submit');
  }
  assert.equal(page.requests.filter(({ options }) => options?.method === 'POST').length, 0);
  const notice = page.document.getElementById('registration-availability-notice');
  assert.match(notice.textContent, /Tài khoản đã có vẫn có thể đăng nhập/);
  await page.registerTab.fire('click');
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /tạm thời chưa khả dụng/);
  assert.equal(page.nodes['admin-login-form'].submit.disabled, false);
  await page.nodes['admin-login-form'].fire('submit');
  assert.ok(page.requests.some(({ path, options }) => path === 'auth/login' && options.method === 'POST'));
});

test('config failure retains the existing flow and a disabled write response then locks both forms', async () => {
  const page = await accountPage(new Error('offline'));
  assert.equal(page.nodes['register-form'].submit.disabled, false);
  assert.equal(page.document.getElementById('registration-availability-notice'), null);
  await page.nodes['register-form'].fire('submit');
  assert.ok(page.requests.some(({ path }) => path === 'auth/register'));
  assert.ok(page.nodes['register-form'].submit.disabled);
  assert.ok(page.nodes['resend-verification-form'].submit.disabled);
  assert.match(page.document.getElementById('registration-availability-notice').textContent, /tạm thời chưa khả dụng/);
});

test('enabled config preserves registration and verification resend controls', async () => {
  const page = await accountPage(true);
  assert.ok(page.nodes['register-form'].controls.every((control) => !control.disabled));
  assert.ok(page.nodes['resend-verification-form'].controls.every((control) => !control.disabled));
  assert.equal(page.document.getElementById('registration-availability-notice').hidden, true);
});

test('login explains an untrusted origin without mislabeling it as a locked account', async () => {
  const page = await accountPage(true, {
    loginResponse: {
      ok: false, status: 403,
      payload: { message: 'Nguồn yêu cầu không được phép.', error: { code: 'UNTRUSTED_ORIGIN' } },
    },
  });

  await page.nodes['login-form'].fire('submit');

  assert.match(page.nodes['login-status'].textContent, /CLIENT_ORIGIN/);
  assert.doesNotMatch(page.nodes['login-status'].textContent, /Tài khoản có thể đang bị khóa/);
});

test('late enabled config preserves loading buttons for registration and verification resend', async () => {
  for (const id of ['register-form', 'resend-verification-form']) {
    let resolveConfig;
    let resolveWrite;
    const config = new Promise((resolve) => { resolveConfig = resolve; });
    const writeResponse = new Promise((resolve) => { resolveWrite = resolve; });
    const page = await accountPage(config, { writeResponse });
    const form = page.nodes[id];
    const submitted = form.fire('submit');
    assert.equal(form.submit.disabled, true);
    assert.equal(form.submit.getAttribute('aria-busy'), 'true');
    resolveConfig(true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(form.submit.disabled, true, `${id} stays disabled while its write is pending`);
    resolveWrite({ ok: false, payload: { message: 'Thử lại sau.' } });
    await submitted;
    assert.equal(form.submit.disabled, false);
  }
});

test('a late enabled config cannot reopen registration after an authoritative disabled write response', async () => {
  let resolveConfig;
  const page = await accountPage(new Promise((resolve) => { resolveConfig = resolve; }));
  await page.nodes['register-form'].fire('submit');
  resolveConfig(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(page.nodes['register-form'].controls.every((control) => control.disabled));
  assert.ok(page.nodes['resend-verification-form'].controls.every((control) => control.disabled));
  assert.equal(page.document.getElementById('registration-availability-notice').hidden, false);
});
