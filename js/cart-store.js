/* Chỉ lưu mã sản phẩm, màu và số lượng; giá/ảnh luôn lấy từ danh mục. */
(function (root) {
  'use strict';
  const key = 'goc-desk:cart:v1';
  const maxQuantity = 99;
  const listeners = new Set();
  const products = root.GocDeskCatalog.products;
  const productFor = (id) => products.find((product) => product.id === id);
  const colorFor = (product, id) => product?.colors.find((color) => color.id === id || color.legacyIds?.includes(id));
  const lineKey = (id, colorId) => id + ':' + colorId;
  const quantityIsValid = (quantity) => Number.isInteger(quantity) && quantity >= 1 && quantity <= maxQuantity;

  function readStoredRows() {
    const raw = root.localStorage.getItem(key);
    if (!raw) return [];
    let rows;
    try { rows = JSON.parse(raw); } catch (_) { throw new Error('Giỏ hàng trên thiết bị không đọc được.'); }
    if (!Array.isArray(rows)) throw new Error('Giỏ hàng trên thiết bị không hợp lệ.');
    return rows;
  }
  function partition(rows) {
    const lines = new Map();
    const unresolved = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') { unresolved.push(row); continue; }
      const product = productFor(row.id);
      const color = colorFor(product, row.colorId);
      if (!product || !color || !quantityIsValid(row.quantity)) { unresolved.push(row); continue; }
      const key = lineKey(row.id, color.id);
      const previous = lines.get(key);
      lines.set(key, { id: row.id, colorId: color.id, quantity: Math.min(maxQuantity, row.quantity + (previous?.quantity || 0)) });
    }
    return { rows: Array.from(lines.values()), unresolved };
  }
  function read() {
    try { return partition(readStoredRows()).rows; } catch (_) { return []; }
  }
  function expand(rows) {
    return rows.map((row) => {
      const product = productFor(row.id);
      const color = product.colors.find((color) => color.id === row.colorId);
      const unitPrice = Number.isFinite(color.price) ? color.price : product.price;
      return { ...row, key: lineKey(row.id, row.colorId), product, color, unitPrice, total: unitPrice * row.quantity };
    });
  }
  function notify() { for (const listener of listeners) listener(); }
  function save(rows, unresolved = []) {
    // Không báo thành công nếu trình duyệt từ chối ghi bộ nhớ.
    root.localStorage.setItem(key, JSON.stringify([...unresolved, ...rows]));
    notify();
    return expand(rows);
  }
  function validate(id, colorId, quantity) {
    const product = productFor(id);
    if (!product || !colorFor(product, colorId)) throw new Error('Sản phẩm hoặc màu đã chọn không hợp lệ.');
    if (!quantityIsValid(quantity)) throw new Error('Vui lòng chọn số lượng nguyên từ 1 đến ' + maxQuantity + '.');
  }
  function add(id, colorId, quantity = 1) {
    validate(id, colorId, quantity);
    colorId = colorFor(productFor(id), colorId).id;
    const { rows, unresolved } = partition(readStoredRows());
    const row = rows.find((row) => row.id === id && row.colorId === colorId);
    if (row) {
      if (row.quantity + quantity > maxQuantity) throw new Error('Mỗi sản phẩm và màu được thêm tối đa ' + maxQuantity + ' món.');
      row.quantity += quantity;
    } else rows.push({ id, colorId, quantity });
    return save(rows, unresolved);
  }
  function addMany(additions) {
    if (!Array.isArray(additions) || !additions.length) return expand(read());
    const { rows, unresolved } = partition(readStoredRows());
    const lines = new Map(rows.map((row) => [lineKey(row.id, row.colorId), row]));

    for (const item of additions) {
      validate(item?.productId, item?.colorId, item?.quantity);
      const product = productFor(item.productId);
      const color = colorFor(product, item.colorId);
      const key = lineKey(item.productId, color.id);
      const quantity = (lines.get(key)?.quantity || 0) + item.quantity;
      if (quantity > maxQuantity) throw new Error('Mỗi sản phẩm và màu được thêm tối đa ' + maxQuantity + ' món.');
      lines.set(key, { id: item.productId, colorId: color.id, quantity });
    }

    root.localStorage.setItem(key, JSON.stringify([...unresolved, ...lines.values()]));
    notify();
    return expand([...lines.values()]);
  }
  function update(id, colorId, quantity) {
    validate(id, colorId, quantity);
    colorId = colorFor(productFor(id), colorId).id;
    const { rows, unresolved } = partition(readStoredRows());
    const row = rows.find((row) => row.id === id && row.colorId === colorId);
    if (!row) throw new Error('Sản phẩm này không còn trong giỏ hàng.');
    row.quantity = quantity;
    return save(rows, unresolved);
  }
  function remove(id, colorId) {
    const { rows, unresolved } = partition(readStoredRows());
    return save(rows.filter((row) => row.id !== id || row.colorId !== colorId), unresolved);
  }
  function clear() { return save([]); }
  function replaceStored(rows) {
    // Keep legacy/unmapped rows available for recovery after a successful member merge.
    root.localStorage.setItem(key, JSON.stringify(rows));
    notify();
  }
  function summary() {
    const items = expand(read());
    return { items, quantity: items.reduce((sum, item) => sum + item.quantity, 0), subtotal: items.reduce((sum, item) => sum + item.total, 0) };
  }
  root.GocDeskCart = { key, maxQuantity, getItems: () => expand(read()), add, addMany, update, remove, clear, replaceStored, summary,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
  if (typeof root.addEventListener === 'function') root.addEventListener('storage', (event) => { if (event.key === key || event.key === null) notify(); });
})(globalThis);
