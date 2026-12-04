import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.events = {};
    this.attributes = {};
    this.classList = { toggle() {} };
    this.hidden = false;
    this.disabled = false;
    this.required = false;
    this.value = '';
    this.textContent = '';
    this.scrollHeight = 0;
    this.scrollTop = 0;
    this.clientHeight = 0;
    if (tag === 'form') {
      this.elements = {
        body: new FakeElement('textarea'),
        displayName: new FakeElement('input'),
        subject: new FakeElement('input'),
      };
      this.reportValidity = () => Object.values(this.elements).every((element) => (
        !element.required || String(element.value || '').trim().length > 0
      ));
    }
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  addEventListener(type, callback) { this.events[type] = callback; }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() {}
}

test('guest chat keeps the temporary token in memory through blocked storage and a retryable API error', async () => {
  const createdElements = [];
  const body = new FakeElement('body');
  const requests = [];
  let sessionReads = 0;
  const sessionStorage = {
    getItem() { sessionReads += 1; throw new Error('storage disabled'); },
    setItem() { throw new Error('storage disabled'); },
    removeItem() { throw new Error('storage disabled'); },
  };
  const document = {
    body,
    hidden: false,
    getElementById() { return null; },
    createElement(tag) { const element = new FakeElement(tag); createdElements.push(element); return element; },
    addEventListener() {},
  };
  const window = {
    GocDeskApi: {
      async request(path, options = {}) {
        requests.push({ path, options });
        if (path === 'auth/me') return { ok: false, status: 401, payload: { message: 'guest' } };
        if (path === 'support/live/sessions' && options.method === 'POST') {
          return { ok: true, status: 201, payload: { data: { session: { id: 'guest-session', status: 'open' }, token: 'one-time-demo-token' } } };
        }
        if (path === 'support/live/sessions/guest-session') {
          const attempts = requests.filter((item) => item.path === path).length;
          if (attempts === 1) return { ok: false, status: 503, payload: { message: 'Temporary service error' } };
          return { ok: true, status: 200, payload: { data: {
            conversation: { id: 'guest-session', status: 'open' },
            messages: [{ id: '1', senderRole: 'guest', senderName: 'Visitor', body: 'Hello' }],
          } } };
        }
        throw new Error(`Unexpected request: ${path}`);
      },
      async json(response) { return response.payload; },
    },
    crypto: { randomUUID: () => 'demo-key' },
    setInterval() { return 1; },
    clearInterval() {},
    addEventListener() {},
  };
  const source = await fs.readFile(new URL('../js/support-chat-widget.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { window, document, sessionStorage, Math });

  const launcher = body.children[0].children[0];
  const panel = body.children[0].children[1];
  const form = panel.children[3];
  const close = panel.children[0].children[1];
  await launcher.events.click();
  form.elements.displayName.value = 'Visitor';
  form.elements.subject.value = 'Product question';
  form.elements.body.value = 'Hello';
  await form.events.submit({ preventDefault() {} });

  const firstRead = requests.find((item) => item.path === 'support/live/sessions/guest-session');
  assert.equal(firstRead.options.headers['X-Chat-Token'], 'one-time-demo-token');
  assert.ok(panel.children[1].textContent.includes('Temporary service error'));

  close.events.click();
  await launcher.events.click();
  const reads = requests.filter((item) => item.path === 'support/live/sessions/guest-session');
  assert.equal(reads.length, 2);
  assert.equal(reads[1].options.headers['X-Chat-Token'], 'one-time-demo-token');
  assert.ok(sessionReads > 0);
  assert.equal(panel.children[2].children.length, 1);
  assert.ok(createdElements.length > 0);
});

test('member chat does not require hidden guest identity fields and posts through the member conversation API', async () => {
  const body = new FakeElement('body');
  const requests = [];
  const intervals = [];
  let created = false;
  let closed = false;
  const document = {
    body,
    hidden: false,
    getElementById() { return null; },
    createElement(tag) { return new FakeElement(tag); },
    addEventListener() {},
  };
  const window = {
    GocDeskApi: {
      async request(path, options = {}) {
        requests.push({ path, options });
        if (path === 'auth/me') return { ok: true, status: 200, payload: { data: { user: { id: 'member-1', role: 'member' } } } };
        if (path === 'support/conversations?status=open&limit=1') {
          return { ok: true, status: 200, payload: { data: { conversations: created ? [{ id: 'member-thread', status: closed ? 'closed' : 'open' }] : [] } } };
        }
        if (path === 'support/conversations' && options.method === 'POST') {
          created = true;
          return { ok: true, status: 201, payload: { data: { conversation: { id: 'member-thread' } } } };
        }
        if (path === 'support/conversations/member-thread/messages?limit=100') {
          return { ok: true, status: 200, payload: { data: { messages: [{ id: '1', senderRole: 'member', body: 'Hello support' }] } } };
        }
        throw new Error(`Unexpected request: ${path}`);
      },
      async json(response) { return response.payload; },
    },
    crypto: { randomUUID: () => 'member-demo-key' },
    setInterval(callback) { intervals.push(callback); return intervals.length; },
    clearInterval() {},
    addEventListener() {},
  };
  const source = await fs.readFile(new URL('../js/support-chat-widget.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { window, document, sessionStorage: {}, Math });

  const launcher = body.children[0].children[0];
  const panel = body.children[0].children[1];
  const form = panel.children[3];
  await launcher.events.click();

  form.elements.body.required = true;
  assert.equal(form.elements.displayName.required, false);
  assert.equal(form.elements.subject.required, true);
  assert.equal(form.elements.body.required, true);
  form.elements.subject.value = 'Product question';
  form.elements.body.value = 'Hello support';
  intervals[0]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(form.elements.body.value, 'Hello support', 'polling must preserve the member draft');
  await form.events.submit({ preventDefault() {} });

  const createRequest = requests.find((item) => item.path === 'support/conversations' && item.options.method === 'POST');
  assert.ok(createRequest);
  assert.equal(JSON.parse(createRequest.options.body).body, 'Hello support');
  assert.equal(requests.some((item) => item.path === 'support/live/sessions'), false);
  assert.equal(form.elements.subject.required, false);
  assert.equal(form.elements.displayName.required, false);
  assert.equal(panel.children[2].children.length, 1);
  assert.equal(panel.children[2].children[0].children[1].textContent, 'Hello support');

  form.elements.body.value = 'Draft to clear when starting another conversation';
  closed = true;
  intervals[0]();
  await new Promise((resolve) => setImmediate(resolve));
  const reset = panel.children[4];
  assert.equal(reset.hidden, false);
  assert.equal(form.hidden, true);
  assert.equal(form.elements.body.value, 'Draft to clear when starting another conversation');
  reset.events.click();
  assert.equal(form.elements.body.value, '');
  assert.equal(form.hidden, false);
  assert.equal(reset.hidden, true);
});
