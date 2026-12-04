import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = (path) => fs.readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [productPage, productScript, contentPage, contentScript, authScript, loyaltyPage, loyaltyScript, dashboardScript, reviewPage, reviewScript] = await Promise.all([
  read('admin-products.html'), read('js/admin-products-live.js'),
  read('admin-content.html'), read('js/admin-content.js'), read('js/admin-auth.js'),
  read('admin-loyalty.html'), read('js/admin-loyalty.js'), read('js/admin-dashboard.js'),
  read('admin-reviews.html'), read('js/admin-reviews.js'),
]);

assert.match(productPage, /js\/admin-products-live\.js/);
assert.match(productScript, /admin\/products/);
assert.match(productScript, /admin\/categories/);
assert.match(productScript, /admin\/brands/);
assert.match(productScript, /admin\/use-cases/);
assert.match(productScript, /specifications/);
assert.match(productScript, /saleStartsAt/);
assert.match(productScript, /method: 'PATCH'/);
assert.doesNotMatch(productPage, /Dữ liệu mẫu|localStorage/);
assert.match(contentPage, /js\/admin-content\.js/);
assert.match(contentScript, /admin\/articles/);
assert.match(contentScript, /admin\/contents/);
assert.match(contentScript, /admin\/article-categories/);
assert.match(contentPage, /name="bannerPosition"/);
assert.match(contentPage, /name="videoPosition"/);
assert.match(contentScript, /metadata\.position/);
assert.match(contentScript, /data-content-position/);
assert.doesNotMatch(contentPage, /Dữ liệu mẫu|localStorage/);
assert.match(authScript, /\['content', \{ url: 'admin-content\.html'/);
assert.match(productPage, /data-product-view="inventory-history"/);
assert.match(productPage, /data-product-view="inventory"/);
assert.match(productPage, /product-inventory-rows/);
assert.match(productPage, /product-stock-movement-rows/);
assert.match(productScript, /admin\/products\/inventory\/movements/);
assert.match(productScript, /exportProductsCsv/);
assert.match(productScript, /stockChangeReason/);
assert.match(loyaltyPage, /loyalty-tier-form/);
assert.match(loyaltyPage, /loyalty-redemption-rows/);
assert.match(loyaltyScript, /admin\/loyalty\/tiers/);
assert.match(loyaltyScript, /admin\/loyalty\/redemptions/);
assert.match(loyaltyScript, /status: 'fulfilled'/);
assert.match(authScript, /'customers', 'loyalty'/);
assert.match(dashboardScript, /orderStatuses\[item\.status\]/);
assert.match(reviewPage, /id="review-load-more"/);
assert.match(reviewScript, /params\.set\('beforeId', nextBeforeId\)/);
assert.match(reviewScript, /pendingReviewIds\.has\(String\(review\.id\)\)/);
assert.match(reviewScript, /review\.moderationStatus !== 'pending'/);
console.log('Passed: Admin product, content, loyalty, and dashboard pages use authenticated Backend data and preserve operational history.');
