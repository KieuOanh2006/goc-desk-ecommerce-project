(() => {
  const api = globalThis.GocDeskApi;
  const localCart = globalThis.GocDeskCart;
  if (!api || !localCart) return;

  let memberPromise;
  let cachedCart = null;

  async function getMember(force = false) {
    if (force) memberPromise = null;
    if (!memberPromise) {
      memberPromise = (async () => {
        const response = await api.request('auth/me', { cache: 'no-store' });
        if (response.status === 401) return null;
        const payload = await api.json(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể kiểm tra phiên đăng nhập.');
        return payload.data?.user || null;
      })();
    }
    return memberPromise;
  }

  function notify(cart) {
    cachedCart = cart;
    globalThis.dispatchEvent(new CustomEvent('gocdesk:cart-updated', {
      detail: { cart, quantity: Number(cart?.totalQuantity || 0), member: true },
    }));
  }

  async function requestCart() {
    const response = await api.request('cart', { cache: 'no-store' });
    const payload = await api.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể tải giỏ hàng thành viên.');
    const cart = payload.data?.cart;
    if (!cart || !Array.isArray(cart.items)) throw new Error('Giỏ hàng máy chủ trả về không hợp lệ.');
    notify(cart);
    return cart;
  }

  async function mutate(path, options) {
    const response = await api.request(path, options);
    const payload = await api.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể cập nhật giỏ hàng.');
    const cart = payload.data?.cart;
    notify(cart);
    return cart;
  }

  async function load() {
    const user = await getMember();
    if (user?.role !== 'member') return { member: false, cart: null };
    return { member: true, cart: await requestCart() };
  }

  async function add(productId, variantId, quantity = 1) {
    const user = await getMember();
    if (user?.role !== 'member') return { member: false, items: localCart.add(productId, variantId, quantity) };
    const cart = await mutate('cart/items', {
      method: 'POST',
      body: JSON.stringify({ variantId: String(variantId), quantity }),
    });
    return { member: true, cart };
  }

  async function addMany(items) {
    const user = await getMember();
    if (user?.role !== 'member') {
      const catalog = globalThis.GocDeskCatalog;
      if (catalog?.ready) await catalog.ready;
      const localItems = items.map((item) => {
        const product = catalog?.products.find((candidate) => candidate.id === item.productId);
        const color = product?.colors.find((candidate) => String(candidate.variantId || candidate.id) === String(item.variantId));
        if (!color) throw new Error('Một sản phẩm trong setup không còn khả dụng trong danh mục.');
        return { productId: product.id, colorId: color.id, quantity: item.quantity };
      });
      return { member: false, items: localCart.addMany(localItems) };
    }
    const cart = await mutate('cart/merge', {
      method: 'POST',
      body: JSON.stringify({ items: items.map((item) => ({ variantId: String(item.variantId), quantity: item.quantity })) }),
    });
    return { member: true, cart };
  }

  async function update(productId, variantId, quantity) {
    const user = await getMember();
    if (user?.role !== 'member') return { member: false, items: localCart.update(productId, variantId, quantity) };
    const cart = await mutate('cart/items/' + encodeURIComponent(variantId), {
      method: 'PUT',
      body: JSON.stringify({ quantity }),
    });
    return { member: true, cart };
  }

  async function remove(productId, variantId) {
    const user = await getMember();
    if (user?.role !== 'member') return { member: false, items: localCart.remove(productId, variantId) };
    const cart = await mutate('cart/items/' + encodeURIComponent(variantId), { method: 'DELETE' });
    return { member: true, cart };
  }

  async function mergeGuestCart(user = null) {
    if (!user) user = await getMember(true);
    if (user?.role !== 'member') return { merged: false, cart: null };
    let stored = [];
    try {
      const raw = localStorage.getItem(localCart.key);
      stored = raw ? JSON.parse(raw) : [];
    } catch {
      throw new Error('Không đọc được giỏ khách trên trình duyệt; giỏ chưa được gộp.');
    }
    if (!Array.isArray(stored)) throw new Error('Giỏ khách không hợp lệ; giỏ chưa được gộp.');
    const catalog = globalThis.GocDeskCatalog;
    if (catalog?.ready) await catalog.ready;
    const itemsByVariant = new Map();
    const unresolved = [];
    for (const item of stored) {
      const product = catalog?.products.find((candidate) => candidate.id === item?.id);
      const variant = product?.colors.find((candidate) => candidate.id === String(item?.colorId)
        || candidate.legacyIds?.includes(String(item?.colorId)));
      const quantityIsValid = Number.isInteger(item?.quantity) && item.quantity >= 1 && item.quantity <= 99;
      if (!variant || !/^[1-9][0-9]{0,19}$/.test(String(variant.variantId || variant.id)) || !quantityIsValid) {
        unresolved.push(item);
        continue;
      }
      const variantId = String(variant.variantId || variant.id);
      const quantity = (itemsByVariant.get(variantId) || 0) + item.quantity;
      if (quantity > 99) {
        unresolved.push(item);
        continue;
      }
      itemsByVariant.set(variantId, quantity);
    }
    const items = [...itemsByVariant].map(([variantId, quantity]) => ({ variantId, quantity }));
    let cart;
    if (items.length) {
      const merged = await mutate('cart/merge', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      cart = merged;
      localCart.replaceStored(unresolved);
    } else {
      cart = await requestCart();
    }
    return { merged: items.length > 0, retainedCount: unresolved.length, cart };
  }

  globalThis.GocDeskMemberCart = Object.freeze({
    add,
    addMany,
    getCached: () => cachedCart,
    getMember,
    load,
    mergeGuestCart,
    remove,
    update,
  });

  getMember().then((user) => {
    if (user?.role === 'member') return requestCart();
    return null;
  }).catch(() => {});
})();
