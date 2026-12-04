(async function (catalog, localCart) {
  'use strict';
  const container = document.getElementById('gd-cart-items');
  const empty = document.getElementById('gd-cart-empty');
  const status = document.getElementById('gd-cart-status');
  const checkout = document.querySelector('.gd-checkout');
  if (!container || !empty || !status) return;

  await (catalog.ready || Promise.resolve());
  if (!catalog.apiAvailable) {
    container.replaceChildren();
    empty.hidden = true;
    status.textContent = catalog.apiError || 'Không thể tải giá và tồn kho. Hãy thử tải lại trang.';
    if (checkout) checkout.disabled = true;
    return;
  }

  let isMember = false;
  let memberCart = null;
  let sessionReady = !globalThis.GocDeskMemberCart;

  function safeImage(value) {
    if (typeof value !== 'string') return 'images/setup-3d-fallback.svg';
    if (/^https:\/\/[^/]+\/\S+$/i.test(value)) return value;
    if (/^\/?images\/[a-z0-9_./-]+$/i.test(value) && !value.split('/').includes('..')) return value.replace(/^\//, '');
    return 'images/setup-3d-fallback.svg';
  }

  function getLines() {
    if (isMember) return memberCart?.items || [];
    return localCart.summary().items;
  }

  function valueFor(item, key) {
    if (isMember) return item[key];
    if (key === 'variantId') return item.color.id;
    if (key === 'productName') return item.product.name;
    if (key === 'productSlug') return item.product.id;
    if (key === 'colorName') return item.color.name;
    if (key === 'colorHex') return item.color.hex;
    if (key === 'unitPrice') return item.unitPrice;
    if (key === 'lineTotal') return item.total;
    if (key === 'imageUrl') return item.color.image;
    if (key === 'sku') return item.color.sku || item.product.id.toUpperCase();
    if (key === 'stockQuantity') return item.color.stockQuantity;
    if (key === 'available') return item.color.stockQuantity > 0;
    return undefined;
  }

  function money(value) {
    return catalog.money(Number(value) || 0);
  }

  function createLine(item) {
    const productName = String(valueFor(item, 'productName') || 'Sản phẩm');
    const slug = String(valueFor(item, 'productSlug') || '');
    const variantId = String(valueFor(item, 'variantId') || '');
    const colorName = String(valueFor(item, 'colorName') || '');
    const colorHex = /^#[0-9a-fA-F]{6}$/.test(valueFor(item, 'colorHex') || '')
      ? valueFor(item, 'colorHex') : '#a9a39a';
    const href = 'product-detail.html?variantId=' + encodeURIComponent(variantId) + '#' + encodeURIComponent(slug);
    const article = document.createElement('article');
    article.className = 'gd-cart-item';
    article.dataset.cartLine = variantId;

    const imageLink = document.createElement('a');
    imageLink.className = 'gd-product-image';
    imageLink.href = href;
    imageLink.setAttribute('aria-label', 'Xem ' + productName + ' — ' + colorName);
    const image = document.createElement('img');
    image.src = safeImage(valueFor(item, 'imageUrl'));
    image.alt = productName + ' — ' + colorName;
    image.width = 160; image.height = 160;
    imageLink.append(image);

    const info = document.createElement('div'); info.className = 'gd-product-info';
    const code = document.createElement('span'); code.className = 'gd-product-code';
    code.textContent = String(valueFor(item, 'sku') || slug).toUpperCase();
    const heading = document.createElement('h2');
    const productLink = document.createElement('a'); productLink.href = href; productLink.textContent = productName;
    heading.append(productLink);
    const variant = document.createElement('p'); variant.className = 'gd-variant';
    const swatch = document.createElement('span'); swatch.className = 'gd-swatch'; swatch.style.backgroundColor = colorHex; swatch.setAttribute('aria-hidden', 'true');
    variant.append(swatch, document.createTextNode(colorName));
    info.append(code, heading, variant);

    const unit = document.createElement('div'); unit.className = 'gd-unit-price';
    const unitLabel = document.createElement('span'); unitLabel.className = 'gd-mobile-label'; unitLabel.textContent = 'Đơn giá';
    unit.append(unitLabel, document.createTextNode(money(valueFor(item, 'unitPrice'))));

    const quantity = document.createElement('div'); quantity.className = 'gd-quantity';
    const inputId = 'cart-qty-' + variantId;
    const label = document.createElement('label'); label.className = 'gd-sr-only'; label.htmlFor = inputId;
    label.textContent = 'Số lượng ' + productName + ' — ' + colorName;
    const input = document.createElement('input');
    input.id = inputId; input.dataset.cartQuantity = ''; input.dataset.product = slug; input.dataset.variantId = variantId;
    input.type = 'number'; input.value = String(item.quantity); input.min = '1'; input.max = '99'; input.step = '1'; input.required = true;
    const remove = document.createElement('button'); remove.type = 'button'; remove.dataset.removeFromCart = ''; remove.dataset.product = slug; remove.dataset.variantId = variantId;
    remove.setAttribute('aria-label', 'Xóa ' + productName + ' màu ' + colorName); remove.textContent = '× Xóa';
    quantity.append(label, input, remove);

    const total = document.createElement('strong'); total.className = 'gd-line-total';
    const totalLabel = document.createElement('span'); totalLabel.className = 'gd-mobile-label'; totalLabel.textContent = 'Thành tiền';
    total.append(totalLabel, document.createTextNode(money(valueFor(item, 'lineTotal'))));
    article.append(imageLink, info, unit, quantity, total);
    if (isMember && valueFor(item, 'available') === false) {
      const warning = document.createElement('p'); warning.className = 'gd-stock-warning'; warning.textContent = 'Sản phẩm hiện không còn đủ tồn kho.';
      article.append(warning);
    }
    return article;
  }

  function render() {
    try {
      const activeId = document.activeElement?.id;
      const lines = getLines();
      container.replaceChildren(...lines.map(createLine));
      empty.hidden = lines.length > 0;
      document.getElementById('gd-table-head').hidden = !lines.length;
      const quantity = isMember
        ? Number(memberCart?.totalQuantity || 0)
        : localCart.summary().quantity;
      const subtotal = isMember ? memberCart?.subtotal || '0' : localCart.summary().subtotal;
      document.getElementById('gd-cart-line-count').textContent = String(lines.length);
      document.getElementById('gd-cart-quantity-count').textContent = quantity + ' sản phẩm';
      document.getElementById('gd-summary-count').textContent = '(' + quantity + ' sản phẩm)';
      document.getElementById('gd-cart-subtotal').textContent = money(subtotal);
      document.getElementById('gd-cart-total').textContent = money(subtotal);
      const voucherDiscount = document.getElementById('gd-voucher-discount');
      if (voucherDiscount) voucherDiscount.textContent = 'Áp dụng ở bước thanh toán';
      const shippingFee = document.getElementById('gd-shipping-fee');
      if (shippingFee) shippingFee.textContent = 'Tính ở bước thanh toán';
      if (checkout) checkout.disabled = !sessionReady || quantity === 0;
      if (activeId?.startsWith('cart-qty-')) document.getElementById(activeId)?.focus();
    } catch {
      status.textContent = 'Chưa đọc được giỏ hàng. Hãy tải lại trang để thử lại.';
    }
  }

  async function updateItem(input) {
    if (!input.reportValidity()) return;
    try {
      if (isMember && globalThis.GocDeskMemberCart) {
        const result = await globalThis.GocDeskMemberCart.update('', input.dataset.variantId, Number(input.value));
        memberCart = result.cart;
      } else {
        localCart.update(input.dataset.product, input.dataset.variantId, Number(input.value));
      }
      status.textContent = 'Đã cập nhật số lượng.';
      render();
    } catch (error) {
      render();
      status.textContent = error.message || 'Chưa lưu được thay đổi. Vui lòng thử lại.';
    }
  }

  container.addEventListener('change', (event) => {
    const input = event.target.closest('input[data-cart-quantity]');
    if (input) updateItem(input);
  });
  container.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-remove-from-cart]');
    if (!button) return;
    button.disabled = true;
    try {
      if (isMember && globalThis.GocDeskMemberCart) {
        const result = await globalThis.GocDeskMemberCart.remove('', button.dataset.variantId);
        memberCart = result.cart;
      } else {
        localCart.remove(button.dataset.product, button.dataset.variantId);
      }
      status.textContent = 'Đã xóa sản phẩm khỏi giỏ hàng.';
      render();
    } catch (error) {
      button.disabled = false;
      status.textContent = error.message || 'Chưa xóa được sản phẩm. Vui lòng thử lại.';
    }
  });
  checkout?.addEventListener('click', () => { window.location.assign('checkout.html'); });
  localCart.subscribe(render);
  window.addEventListener('gocdesk:cart-updated', (event) => {
    if (event.detail?.member) { isMember = true; memberCart = event.detail.cart; sessionReady = true; render(); }
  });
  window.addEventListener('pageshow', render);

  try {
    const result = await globalThis.GocDeskMemberCart?.load();
    isMember = Boolean(result?.member);
    memberCart = result?.cart || null;
    sessionReady = true;
  } catch (error) {
    sessionReady = false;
    status.textContent = error.message || 'Không thể kiểm tra giỏ thành viên. Hãy thử lại.';
  }
  render();
})(globalThis.GocDeskCatalog, globalThis.GocDeskCart);
