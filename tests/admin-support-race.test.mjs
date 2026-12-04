import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.events = {};
    this.attributes = {};
    this.classList = { toggle() {} };
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.scrollHeight = 0;
    this.scrollTop = 0;
    this.clientHeight = 0;
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  addEventListener(type, callback) { this.events[type] = callback; }
  setAttribute(name, value) { this.attributes[name] = value; }
}

test('late member inbox responses cannot overwrite the selected guest inbox', async () => {
  const ids = [
    'support-admin-status', 'support-admin-list', 'support-admin-thread', 'support-admin-title',
    'support-member-info', 'support-admin-actions', 'support-filter', 'support-refresh',
    'support-admin-reply', 'support-toggle-status', 'support-assign-self', 'support-load-more',
    'support-load-older',
  ];
  const elements = new Map(ids.map((id) => [id, new FakeElement()]));
  const tabs = ['member', 'guest'].map((kind) => {
    const tab = new FakeElement('button');
    tab.dataset.supportTab = kind;
    return tab;
  });
  let resolveMember;
  let markMemberRequest;
  const memberRequestStarted = new Promise((resolve) => { markMemberRequest = resolve; });
  const delayedMemberResponse = new Promise((resolve) => { resolveMember = resolve; });

  const window = {
    GocDeskApi: {
      async request(path) {
        if (path.startsWith('admin/support/conversations?')) {
          markMemberRequest();
          return delayedMemberResponse;
        }
        if (path.startsWith('admin/support/live/sessions')) {
          return { ok: true, payload: { data: { conversations: [{
            id: 'guest-current', subject: 'Guest queue current', displayName: 'Visitor',
            lastMessage: 'Need help', status: 'open', unreadCount: 0,
          }] } } };
        }
        throw new Error(`Unexpected path: ${path}`);
      },
      async json(response) { return response.payload; },
    },
    GDAdminAuth: { ready: Promise.resolve({ id: '4' }), getApiEndpoint: (path) => path },
    setInterval() { return 1; },
  };
  const document = {
    hidden: false,
    getElementById(id) { return elements.get(id) || null; },
    querySelectorAll(selector) { return selector === '[data-support-tab]' ? tabs : []; },
    createElement(tag) { return new FakeElement(tag); },
  };
  const source = await fs.readFile(new URL('../js/admin-support.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { window, document, URLSearchParams, encodeURIComponent });

  await memberRequestStarted;
  tabs[1].events.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get('support-admin-list').children[0].children[0].textContent, 'Guest queue current');

  resolveMember({ ok: true, payload: { data: { conversations: [{
    id: 'member-stale', subject: 'Stale member queue', memberName: 'Member', memberEmail: 'member@example.test',
    lastMessage: 'Old response', status: 'open', unreadCount: 0,
  }] } } });
  await new Promise((resolve) => setImmediate(resolve));
  const renderedSubjects = elements.get('support-admin-list').children.map((item) => item.children[0]?.textContent);
  assert.deepEqual(renderedSubjects, ['Guest queue current']);
});
