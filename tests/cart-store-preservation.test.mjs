import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');
const [productData, catalogUtils, cartStore] = await Promise.all([
  read('js/product-data.js'), read('js/catalog-utils.js'), read('js/cart-store.js'),
]);

function setupCart() {
  const stored = new Map();
  const context = vm.createContext({
    Intl,
    localStorage: {
      getItem(key) { return stored.get(key) ?? null; },
      setItem(key, value) { stored.set(key, value); },
    },
  });
  vm.runInContext(productData, context);
  vm.runInContext(catalogUtils, context);
  vm.runInContext(cartStore, context);
  return { cart: context.GocDeskCart, catalog: context.GocDeskCatalog, stored };
}

test('Cart edits preserve unresolved lines and restore them when catalog data returns', () => {
  const { cart, catalog, stored } = setupCart();
  const known = catalog.products[0];
  const unresolved = { id: 'catalog-item-not-loaded', colorId: known.colors[0].id, quantity: 2, price: 1 };
  stored.set(cart.key, JSON.stringify([
    { id: known.id, colorId: known.colors[0].id, quantity: 1, price: 1 },
    unresolved,
  ]));

  cart.add(known.id, known.colors[0].id, 1);
  assert.equal(cart.summary().subtotal, known.price * 2);
  assert.deepEqual(JSON.parse(stored.get(cart.key))[0], unresolved);

  cart.update(known.id, known.colors[0].id, 3);
  cart.addMany([{ productId: known.id, colorId: known.colors[1].id, quantity: 1 }]);
  cart.remove(known.id, known.colors[1].id);
  assert.deepEqual(JSON.parse(stored.get(cart.key))[0], unresolved);

  catalog.products.push({ ...known, id: unresolved.id });
  assert.equal(cart.getItems().some((item) => item.id === unresolved.id && item.quantity === 2), true);
});
