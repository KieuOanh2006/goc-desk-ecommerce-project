import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/product-detail.js', import.meta.url), 'utf8');

class Element {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.children = [];
    this.events = {};
    this.dataset = {};
    this.attributes = {};
    this.style = { setProperty() {} };
    this._textContent = '';
    this.hidden = false;
    this.value = '';
  }
  get textContent() { return this._textContent + this.children.map((child) => child.textContent || '').join(''); }
  set textContent(value) { this._textContent = String(value ?? ''); this.children = []; }
  get lastElementChild() { return this.children.at(-1); }
  get childElementCount() { return this.children.length; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); return child; }
  insertBefore(child, before) { const index = this.children.indexOf(before); this.children.splice(index < 0 ? this.children.length : index, 0, child); }
  replaceChildren(...children) { this._textContent = ''; this.children = [...children]; }
  addEventListener(type, handler) { (this.events[type] ||= []).push(handler); }
  fire(type, event = {}) { for (const handler of this.events[type] || []) handler(event); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  setAttributeNS(_namespace, name, value) { this.setAttribute(name, value); }
  add(option) { this.append(option); }
  reportValidity() { return true; }
  reset() {}
}

function descendants(element) {
  return [element, ...element.children.flatMap(descendants)];
}

test('Live product detail renders API recommendations and adds by slug', async () => {
  const root = new Element('section'); root.hidden = true;
  const legacy = new Element('div');
  const document = {
    title: '',
    getElementById(id) { return id === 'api-product-detail' ? root : null; },
    querySelector(selector) { return selector === '.subpage-body:not(#api-product-detail)' ? legacy : null; },
    createElement(tagName) { return new Element(tagName); },
    createTextNode(text) { const node = new Element('#text'); node.textContent = text; return node; },
  };
  const catalog = {
    apiAvailable: true,
    ready: Promise.resolve(),
    categories: [{ id: 'lamp', name: 'Đèn bàn' }],
    products: [
      { id: 'desk-lamp', category: 'lamp', categoryName: 'Đèn bàn', brandName: 'Maker', name: 'Desk lamp', fullName: 'Desk lamp', description: 'A lamp', image: 'images/lamp.jpg', price: 500000, colors: [{ id: '31', variantId: '31' }] },
      { id: 'keyboard', category: 'keyboard', categoryName: 'Bàn phím', brandName: 'Maker', name: 'Keyboard', fullName: 'Keyboard', description: 'A keyboard', image: 'images/keyboard.jpg', price: 700000, colors: [{ id: '41', variantId: '41' }] },
    ],
    safeImageUrl(value) { return value || 'images/setup-3d-fallback.svg'; },
    decodeText(value) { return String(value).replace(/&quot;/g, '"'); },
    money(value) { return String(value) + ' ₫'; },
    productUrl(product) { return 'product-detail.html#' + encodeURIComponent(product.id); },
  };
  const productData = {
    id: '21', slug: 'desk-lamp', name: 'Desk lamp', imageUrl: 'images/lamp.jpg',
    categoryName: 'Đèn bàn', shortDescription: 'A lamp', description: 'A &quot;warm&quot; lamp',
    variants: [{ id: '31', colorName: 'Trắng', colorHex: '#ffffff', effectivePrice: 500000, stockQuantity: 2, imageUrl: 'images/lamp-white.jpg' }],
    specifications: { power: '5W' },
  };
  const hiddenCategoryProduct = {
    id: '22', slug: 'keyboard', name: 'Keyboard', imageUrl: 'images/keyboard.jpg',
    categoryName: 'Bàn phím', shortDescription: 'A keyboard', description: 'A keyboard',
    variants: [{ id: '41', colorName: 'Đen', colorHex: '#222222', effectivePrice: 700000, stockQuantity: 1, imageUrl: 'images/keyboard-black.jpg' }],
    specifications: {},
  };
  const added = [];
  const requests = [];
  const windowEvents = {};
  const window = {
    location: new URL('https://goc.test/product-detail.html#desk-lamp'),
    history: { replaceState() {} },
    addEventListener(type, handler) { windowEvents[type] = handler; },
  };
  const context = vm.createContext({
    document, window, GocDeskCatalog: catalog,
    GocDeskApi: {
      async request(path) { requests.push(path); return { ok: true, path }; },
      async json(response) {
        if (response.path === 'products/desk-lamp') return { data: productData };
        if (response.path === 'products/keyboard') return { data: hiddenCategoryProduct };
        if (response.path.startsWith('recommendations?')) return { data: { products: [
          { slug: 'api-only-recommendation', name: 'Gợi ý từ API', imageUrl: 'images/recommendation.jpg', effectivePrice: 700000, reason: 'Cùng danh mục' },
        ] } };
        return { data: { count: 0, reviews: [] } };
      },
    },
    GocDeskCart: { add(...args) { added.push(args); } },
    URL, URLSearchParams,
    Option: class extends Element { constructor(label, value) { super('option'); this.textContent = label; this.value = value; } },
  });
  vm.runInContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(root.hidden, false);
  assert.equal(root.children[0].className, 'product-detail');
  assert.equal(root.children[0].id, 'desk-lamp');
  assert.equal(legacy.hidden, true);
  assert.equal(catalog.products[0].id, 'desk-lamp');
  assert.equal(catalog.products[0].backendId, '21');
  assert.equal(catalog.products[0].colors[0].id, '31');
  assert.equal(document.title, 'Desk lamp | Góc Desk');
  assert.equal(descendants(root).find((node) => node.className === 'detail-tagline')?.textContent, 'A "warm" lamp');
  assert.equal(requests.includes('products/desk-lamp/reviews'), true);
  assert.equal(requests.includes('recommendations?productSlug=desk-lamp&limit=4'), true);

  const nodes = descendants(root.children[0]);
  const relatedGrid = nodes.find((node) => node.className === 'related-grid');
  assert.ok(relatedGrid);
  assert.equal(relatedGrid.children.length, 1);
  assert.equal(relatedGrid.children[0].children[0].href, 'product-detail.html#api-only-recommendation');
  assert.equal(catalog.products.some((item) => item.id === 'api-only-recommendation'), false);
  const addButton = nodes.find((node) => node.tagName === 'button' && node.textContent === 'Thêm vào giỏ hàng');
  assert.ok(addButton);
  addButton.fire('click');
  await Promise.resolve();
  assert.deepEqual(added, [['desk-lamp', '31', 1]]);

  window.location = new URL('https://goc.test/product-detail.html#keyboard');
  windowEvents.hashchange();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(root.children[0].id, 'keyboard');
  assert.equal(document.title, 'Keyboard | Góc Desk');
  const breadcrumb = descendants(root.children[0]).find((node) => node.className === 'breadcrumb');
  assert.equal(breadcrumb.children[2].tagName, 'span', 'A hidden category stays visible in the breadcrumb without a broken category link.');
});
