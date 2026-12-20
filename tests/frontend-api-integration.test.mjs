import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = (path) => fs.readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [products, account, accountScript, accountCss, detailScript, detailCss, rewardsScript, homeScript] = await Promise.all([
  read('products.html'), read('account.html'), read('js/account.js'), read('css/account.css'),
  read('js/product-detail.js'), read('css/product-pages.css'), read('js/rewards.js'), read('js/home-products.js'),
]);

assert.match(products, /<fieldset data-filter-group="price">[\s\S]*?name="price"/);
assert.match(products, /<fieldset data-filter-group="brand">[\s\S]*?name="brand"/);
assert.equal((account.match(/data-account-panel="[^"]+"/g) || []).length, 8);
assert.equal((account.match(/view-heading-number">\d{2} \/ 08/g) || []).length, 8);
assert.match(accountScript, /pending_confirmation:\s*'Chờ xác nhận'/);
assert.match(accountScript, /cancelled:\s*'Đã hủy'/);
assert.match(accountScript, /const cancellable = new Set\(\['pending_confirmation'\]\)/);
assert.match(accountScript, /setStatus\(cancelStatus, error\.message \|\| 'Không thể hủy đơn\.', 'error'\)/);
assert.match(accountScript, /Mã voucher: \$\{item\.voucherCode\}/);
assert.match(accountScript, /const voucherCode = payload\.data\?\.redemption\?\.voucherCode/);
assert.match(accountScript, /const guestCartMerge = \['review', 'setup-share'\]\.includes\(nextPage\) \? null :/);
assert.match(accountScript, /const goToReview = \(\) =>[\s\S]{0,350}?guestCartMerge\.catch\([\s\S]{0,220}?goToReview\(\);/);
assert.match(accountScript, /Mã voucher: '\s*\+ voucherCode/);
assert.match(accountScript, /\['admin', 'login', 'register'\]/);
assert.match(accountCss, /\.account-order-card\s*\{/);
assert.match(detailScript, /id:\s*slug,\s*backendId:\s*String\(payload\.data\.id\)/);
assert.match(detailScript, /appendRelatedProducts\(article, product\)/);
assert.match(detailScript, /recommendations\?productSlug=\$\{encodeURIComponent\(product\.slug\)\}&limit=4/);
assert.match(detailScript, /Array\.isArray\(payload\.data\?\.products\)/);
assert.match(detailCss, /\.api-product-detail\s*>\s*\.product-detail\s*\{\s*display:\s*block/);
assert.match(rewardsScript, /\?\.overview \|\| null/);
assert.match(rewardsScript, /account\.html#register/);
assert.match(rewardsScript, /account\.html#login/);
assert.doesNotMatch(rewardsScript, /in database|API|Backend/);
assert.match(homeScript, /featuredHeading\.textContent = 'Sản phẩm trong danh mục'/);
assert.match(homeScript, /users\/me\/recommendations\?limit=6/);
assert.match(homeScript, /recommendations\?limit=6/);
assert.match(homeScript, /recommendationGrid\.replaceChildren\(fragment\)/);
console.log('Passed: catalog filters, API product detail, account loyalty and order handling, and Rewards CTAs.');
