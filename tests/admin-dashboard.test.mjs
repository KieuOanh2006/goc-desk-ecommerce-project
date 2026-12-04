import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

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
