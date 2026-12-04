import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const html = await fs.readFile(new URL('../admin-dashboard.html', import.meta.url), 'utf8');
const script = await fs.readFile(new URL('../js/admin-dashboard.js', import.meta.url), 'utf8');
const adminCss = await fs.readFile(new URL('../css/admin.css', import.meta.url), 'utf8');

test('admin dashboard reads live API data and does not load a generated sample dataset', async () => {
  assert.match(html, /js\/admin-dashboard\.js/);
  assert.doesNotMatch(html, /admin-dashboard-data\.js|Dữ liệu mẫu/);
  assert.match(html, /Số liệu trực tiếp từ MySQL/);
  assert.match(script, /admin\/dashboard/);
  assert.match(script, /completedRevenue/);
  assert.match(script, /activeCustomers/);
  assert.match(html, /page-admin-dashboard-live/);
  assert.match(adminCss, /\.admin-section-nav a\[aria-current="page"\]/);
  assert.match(adminCss, /text-decoration:\s*none/);
  await assert.rejects(fs.access(new URL('../js/admin-dashboard-data.js', import.meta.url)));
});

function node(tag = 'div') {
  return {
    tag, children: [], attributes: {}, style: {}, listeners: {}, value: '', disabled: false,
    classList: { add() {}, remove() {} },
    set textContent(value) { this.text = String(value); this.children = []; },
    get textContent() { return (this.text || '') + this.children.map((child) => child.textContent).join(' '); },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.text = ''; this.children = items; },
    setAttribute(key, value) { this.attributes[key] = String(value); },
    addEventListener(event, callback) { this.listeners[event] = callback; },
    insertRow() { const item = node('tr'); this.append(item); return item; },
    createTHead() { const item = node('thead'); this.append(item); return item; },
    createTBody() { const item = node('tbody'); this.append(item); return item; },
    reportValidity() { return true; },
  };
}
const descendants = (root, tag) => root.children.flatMap((child) => [...(child.tag === tag ? [child] : []), ...descendants(child, tag)]);
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function dashboardHarness(request) {
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((match) => match[1]);
  const nodes = new Map(ids.map((id) => [id, node()]));
  const document = { getElementById: (id) => nodes.get(id), createElement: node, createElementNS: (_ns, tag) => node(tag), querySelectorAll: () => [] };
  vm.runInNewContext(script, {
    document, Intl, Date, URLSearchParams,
    window: { GDAdminAuth: { ready: Promise.resolve(), getApiEndpoint: (endpoint) => endpoint }, GocDeskApi: { request, json: async (response) => response.payload } },
  });
  await tick();
  return nodes;
}
const response = (dashboard) => ({ ok: true, payload: { data: { dashboard } } });
function fixture(overrides = {}) {
  return {
    from: '2026-12-01', to: '2026-12-03',
    metrics: { completedRevenue: 150000, orders: 4, completedOrders: 1, activeOrders: 2, activeCustomers: 5, newCustomers: 2 },
    daily: [{ date: '2026-12-02', completedRevenue: 150000 }],
    reports: { traffic: { daily: [{ date: '2026-12-02', views: 8 }], viewers: 4, convertedCustomers: 1 }, warranty: [{ status: 'resolved', count: 2 }] },
    ...overrides,
  };
}

test('charts use API numbers, fill missing days, and show the conversion denominator', async () => {
  const nodes = await dashboardHarness(async () => response(fixture()));
  assert.equal(nodes.get('dashboard-kpis').children.length, 6);
  const daily = nodes.get('dashboard-daily');
  assert.equal(descendants(daily, 'circle').length, 3);
  assert.match(daily.textContent, /150\.000/);
  assert.equal(descendants(daily, 'tbody')[0].children.length, 3);
  const points = descendants(daily, 'circle');
  assert.equal(points[0].attributes.cy, '172');
  assert.equal(points[1].attributes.cy, '8');
  assert.match(nodes.get('dashboard-order-chart').textContent, /Trạng thái khác 1/);
  assert.match(nodes.get('dashboard-conversion-chart').textContent, /25%/);
  assert.match(nodes.get('dashboard-conversion-chart').textContent, /Chưa đặt hàng 3/);
  assert.match(nodes.get('dashboard-warranty-chart').textContent, /Đã giải quyết 2/);
  assert.doesNotMatch(html, /dashboard-report-links|Mở màn quản lý liên quan/);
});

test('empty reports and a one-day range never fabricate conversions or invalid SVG coordinates', async () => {
  const data = fixture({ from: '2026-12-01', to: '2026-12-01', daily: [], reports: { traffic: { daily: [], viewers: 0, convertedCustomers: 0 }, warranty: [] } });
  const nodes = await dashboardHarness(async () => response(data));
  const daily = nodes.get('dashboard-daily');
  assert.equal(descendants(daily, 'circle').length, 1);
  assert.equal(descendants(daily, 'circle')[0].attributes.cx, '300');
  assert.match(nodes.get('dashboard-conversion-chart').textContent, /Chưa có thành viên xem/);
  assert.doesNotMatch(nodes.get('dashboard-conversion-chart').textContent, /0%/);
  assert.match(nodes.get('dashboard-warranty-chart').textContent, /Chưa có yêu cầu bảo hành/);
  for (const root of nodes.values()) for (const path of descendants(root, 'path')) assert.doesNotMatch(path.attributes.d || '', /NaN|Infinity/);
});

test('an older response cannot replace the selected range and errors clear charts and disable export', async () => {
  let finishFirst;
  let calls = 0;
  const nodes = await dashboardHarness(async () => {
    calls += 1;
    if (calls === 1) return new Promise((resolve) => { finishFirst = resolve; });
    if (calls === 2) return response(fixture());
    throw new Error('Mất kết nối');
  });
  await nodes.get('dashboard-refresh').listeners.click();
  const oldData = fixture(); oldData.metrics.orders = 99;
  finishFirst(response(oldData)); await tick();
  assert.doesNotMatch(nodes.get('dashboard-kpis').textContent, /99/);
  assert.equal(nodes.get('dashboard-export').disabled, false);
  await nodes.get('dashboard-refresh').listeners.click();
  assert.equal(nodes.get('dashboard-export').disabled, true);
  assert.equal(nodes.get('dashboard-status').textContent, 'Mất kết nối');
  for (const id of ['dashboard-daily', 'dashboard-order-chart', 'dashboard-customer-chart', 'dashboard-traffic-chart', 'dashboard-conversion-chart', 'dashboard-warranty-chart']) assert.equal(nodes.get(id).children.length, 0);
});
