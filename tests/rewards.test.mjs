import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

class Element {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.attributes = {};
    this.events = {};
    this.children = [];
    this._textContent = '';
    this.disabled = false;
    this.hidden = false;
    this.open = false;
    this.className = '';
  }
  get textContent() { return this._textContent + this.children.map((child) => child.textContent || '').join(''); }
  set textContent(value) { this._textContent = String(value ?? ''); this.children = []; }
  addEventListener(type, handler) { (this.events[type] ||= []).push(handler); }
  fire(type, event = {}) { for (const handler of this.events[type] || []) handler(event); }
  click() { if (!this.disabled) this.fire('click', { target: this }); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this._textContent = ''; this.children = [...children]; }
  querySelector(selector) { return selector === '.member-points-live' ? this.children.find((child) => child.className === 'member-points-live') || null : null; }
  querySelectorAll(selector) { return selector === '.reward-card' ? this.children.filter((child) => child.className === 'reward-card') : []; }
}

function makePage({ member = false } = {}) {
  const tierGrid = new Element(); const rewardGrid = new Element(); const overview = new Element();
  const filters = ['all', 'gift', 'voucher'].map((value) => new Element({ rewardFilter: value }));
  const nodes = Object.fromEntries([
    'reward-dialog', 'reward-dialog-title', 'reward-dialog-cost', 'reward-dialog-note',
    'reward-dialog-status', 'reward-save', 'reward-results-status', 'member-overview',
  ].map((id) => [id, new Element()]));
  nodes['member-overview'] = overview;
  const dialog = nodes['reward-dialog']; const closer = new Element({ closeReward: '' });
  dialog.querySelectorAll = () => [closer];
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.fire('close'); };
  const registerCta = new Element(); const loginCta = new Element();
  registerCta.attributes.popovertarget = 'rewards-account-info';
  loginCta.attributes.popovertarget = 'rewards-account-info';
  const tierCopy = new Element(); const how = new Element(); const faq = new Element(); const rulesNote = new Element();
  how.querySelectorAll = () => [new Element(), new Element(), new Element()];
  const elements = {
    '.member-tier-grid': tierGrid,
    '.reward-grid': rewardGrid,
    '.rewards-policy-note': rulesNote,
    '.rewards-register button': registerCta,
    '.rewards-overview button.rewards-outline': loginCta,
    '#member-tiers .rewards-section-heading p:last-child': tierCopy,
    '#rewards-how .rewards-steps': how,
    '#rewards-faq details:last-of-type p': faq,
  };
  const routes = []; const requests = [];
  const body = { classList: { remove() {} } };
  const document = {
    body,
    querySelector(selector) { return elements[selector] || null; },
    querySelectorAll(selector) { return selector === '#reward-filters [data-reward-filter]' ? filters : []; },
    getElementById(id) { return nodes[id] || null; },
    createElement() { return new Element(); },
    createTextNode(text) { const node = new Element(); node.textContent = text; return node; },
  };
  const values = {
    'auth/me': { user: member ? { role: 'member' } : null },
    'loyalty/me': { overview: { pointsBalance: 1250, tier: { name: 'Bronze' } } },
    'loyalty/tiers': { tiers: [{ id: 'bronze', name: 'Bronze', qualifyingSpendThreshold: '0', benefits: ['Tích điểm'] }] },
    'loyalty/rewards': { rewards: [
      { id: 'voucher-a', type: 'voucher', name: 'Voucher bàn làm việc', pointsCost: 500, description: 'Dùng cho lần mua tiếp theo.' },
      { id: 'gift-a', type: 'gift', name: 'Khay đựng đồ', pointsCost: 800, description: 'Quà tặng.' },
    ] },
    'loyalty/rules': { rules: [] },
  };
  const window = {
    location: { assign(path) { routes.push(path); } },
    GocDeskApi: {
      async request(path, options = {}) { requests.push({ path, options }); return { ok: true, path, options }; },
      async json(response) {
        if (response.path === 'loyalty/redeem') return { data: { redemption: { voucherCode: 'GD-THANKS-01' } } };
        return { data: values[response.path] || {} };
      },
    },
  };
  vm.runInNewContext(source, { document, window, BigInt, Intl });
  return { tierGrid, rewardGrid, filters, nodes, dialog, closer, overview, registerCta, loginCta, routes, requests, faq, tierCopy, rulesNote };
}

const source = await readFile(new URL('../js/rewards.js', import.meta.url), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('Rewards reads the loyalty overview envelope and renders current point balance', async () => {
  const page = makePage({ member: true });
  await settle();

  assert.match(page.overview.textContent, /Số dư: 1\.250 điểm/);
  assert.match(page.overview.textContent, /Hạng: Bronze/);
  assert.equal(page.rewardGrid.children.length, 2);
  assert.equal(page.tierGrid.children.length, 1);
});

test('Rewards registration and login calls open the matching account forms', async () => {
  const page = makePage();
  await settle();

  page.registerCta.click(); page.loginCta.click();
  assert.deepEqual(page.routes, ['account.html#register', 'account.html#login']);
  assert.equal(page.registerCta.attributes.popovertarget, undefined);
  assert.equal(page.loginCta.attributes.popovertarget, undefined);
  page.rewardGrid.children[0].children.at(-1).click();
  assert.equal(page.nodes['reward-save'].textContent, 'Đăng nhập để đổi');
  page.nodes['reward-save'].click();
  assert.equal(page.routes.at(-1), 'account.html#login');
});

test('Rewards filters, redemption confirmation and customer copy use live catalog values', async () => {
  const page = makePage({ member: true });
  await settle();

  page.filters[2].click();
  assert.deepEqual(page.rewardGrid.children.map((card) => card.hidden), [false, true]);
  page.rewardGrid.children[0].children.at(-1).click();
  assert.equal(page.dialog.open, true);
  page.nodes['reward-save'].click();
  await settle();
  assert.match(page.nodes['reward-dialog-status'].textContent, /GD-THANKS-01/);
  assert.equal(page.requests.some((request) => request.path === 'loyalty/redeem'), true);
  assert.doesNotMatch(page.faq.textContent, /API|Backend|database/i);
  assert.doesNotMatch(page.tierCopy.textContent, /Admin|cấu hình/i);
  assert.doesNotMatch(page.rulesNote.textContent, /API|Backend|database|Admin/i);
});
