import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = (file) => fs.readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const [page, script, auth] = await Promise.all([
  read('admin-customers.html'), read('js/admin-customers.js'), read('js/admin-auth.js'),
]);

assert.match(page, /data-admin-role="customers"/);
assert.match(page, /js\/admin-customers\.js/);
assert.match(page, /id="customers-query"/);
assert.match(page, /id="customer-detail"/);
assert.match(script, /admin\/customers/);
assert.match(script, /completedSpend/);
assert.match(script, /supportConversationCount/);
assert.doesNotMatch(page + script, /Dữ liệu mẫu|localStorage|GDAdminManagement|Khách hàng \+id/);
assert.doesNotMatch(page, /admin-dashboard-data\.js|admin-management-store\.js|admin-management\.js/);
assert.match(auth, /\['customers', \{ url: 'admin-customers\.html'/);
console.log('Passed: Admin customer management reads member and order details from authenticated Backend APIs.');
