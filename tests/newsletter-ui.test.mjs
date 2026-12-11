import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');

function element() {
  return {
    textContent: '', hidden: true, disabled: false, events: {}, classes: new Set(),
    classList: {
      add(name) { this.owner.classes.add(name); },
      remove(name) { this.owner.classes.delete(name); },
    },
    addEventListener(type, callback) { this.events[type] = callback; },
    focus() { this.focused = true; },
  };
}

function createPreferencesPage(search, { response = { ok: true }, payload = { data: { confirmed: true } }, requestError } = {}) {
  const ids = ['newsletter-action-form', 'newsletter-action', 'newsletter-title', 'newsletter-description', 'newsletter-action-status'];
  const nodes = new Map(ids.map((id) => [id, element()]));
  for (const node of nodes.values()) node.classList.owner = node;
  const requests = [];
  const context = vm.createContext({
    URLSearchParams,
    document: { getElementById: (id) => nodes.get(id) },
    window: {
      location: { search },
      GocDeskApi: {
        async request(path, options) {
          requests.push({ path, options });
          if (requestError) throw requestError;
          return response;
        },
        async json() { return payload; },
      },
    },
  });
  return { context, nodes, requests };
}

test('newsletter preferences never confirm or unsubscribe on a link preview GET', async () => {
  const [script, page, footer] = await Promise.all([
    read('js/newsletter-preferences.js'), read('newsletter-preferences.html'), read('js/layout.js'),
  ]);
  new vm.Script(script, { filename: 'newsletter-preferences.js' });
  const confirmation = createPreferencesPage('?confirm=one-time-token');
  vm.runInContext(script, confirmation.context);
  assert.equal(confirmation.requests.length, 0);
  assert.equal(confirmation.nodes.get('newsletter-action-form').hidden, false);
  assert.equal(confirmation.nodes.get('newsletter-action').textContent, 'Xác nhận đăng ký');

  const unsubscribe = createPreferencesPage('?unsubscribe=one-time-token');
  vm.runInContext(script, unsubscribe.context);
  assert.equal(unsubscribe.requests.length, 0);
  assert.equal(unsubscribe.nodes.get('newsletter-action').textContent, 'Hủy đăng ký');

  const invalid = createPreferencesPage('');
  vm.runInContext(script, invalid.context);
  assert.equal(invalid.nodes.get('newsletter-action-form').hidden, true);
  assert.match(invalid.nodes.get('newsletter-title').textContent, /không hợp lệ/i);
  assert.match(page, /id="newsletter-action-form" hidden/);
  assert.match(footer, /input type="checkbox" name="consent" required/);
  assert.match(footer, /if \(!email \|\| !form\.elements\.consent\.checked\) return/);
});

test('newsletter preferences post the selected action only after explicit button submission', async () => {
  const script = await read('js/newsletter-preferences.js');
  for (const [search, action, resultKey, successText] of [
    ['?confirm=confirm-token', 'confirm', 'confirmed', 'Đăng ký nhận tin đã được xác nhận.'],
    ['?unsubscribe=unsubscribe-token', 'unsubscribe', 'unsubscribed', 'Bạn đã hủy đăng ký nhận tin.'],
  ]) {
    const page = createPreferencesPage(search, { payload: { data: { [resultKey]: true } } });
    vm.runInContext(script, page.context);
    const form = page.nodes.get('newsletter-action-form');
    let prevented = false;
    await form.events.submit({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.deepEqual(JSON.parse(JSON.stringify(page.requests)), [{
      path: `newsletter/${action}`,
      options: { method: 'POST', body: JSON.stringify({ token: search.split('=')[1] }) },
    }]);
    assert.equal(page.nodes.get('newsletter-action-status').textContent, successText);
    assert.equal(page.nodes.get('newsletter-action').disabled, false);
  }
});

test('newsletter confirmation failures stay visible and allow the user to retry', async () => {
  const script = await read('js/newsletter-preferences.js');
  const page = createPreferencesPage('?confirm=confirm-token', { requestError: new Error('Backend unavailable') });
  vm.runInContext(script, page.context);
  await page.nodes.get('newsletter-action-form').events.submit({ preventDefault() {} });
  assert.match(page.nodes.get('newsletter-action-status').textContent, /Backend unavailable/);
  assert.equal(page.nodes.get('newsletter-action-status').classes.has('is-error'), true);
  assert.equal(page.nodes.get('newsletter-action').disabled, false);
});

test('admin newsletter is role-gated and renders user-controlled values as text', async () => {
  const [page, script, auth] = await Promise.all([
    read('admin-newsletter.html'), read('js/admin-newsletter.js'), read('js/admin-auth.js'),
  ]);
  assert.match(page, /data-admin-role="newsletter"/);
  assert.match(page, /id="newsletter-campaign-form"/);
  assert.match(page, /Chỉ người đã bấm xác nhận email được nhận chiến dịch/);
  assert.match(auth, /\['newsletter', \{ url: 'admin-newsletter\.html'/);
  assert.match(auth, /sections: \['products', 'reviews', 'content', 'newsletter'\]/);
  assert.match(script, /admin\/newsletter\/campaigns/);
  assert.match(script, /window\.confirm\(/);
  assert.match(script, /item\.subject\)/);
  assert.match(script, /textContent/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML/);
});
