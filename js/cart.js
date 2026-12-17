(async function (catalog, localCart) {
  'use strict';
  const container = document.getElementById('gd-cart-items');
  const empty = document.getElementById('gd-cart-empty');
  const status = document.getElementById('gd-cart-status');
  const checkout = document.querySelector('.gd-checkout');
  const voucherInput = document.getElementById('gd-coupon-input');
  const voucherApply = document.getElementById('gd-coupon-apply');
  const voucherClear = document.getElementById('gd-coupon-clear');
  const voucherStatus = document.getElementById('gd-voucher-status');
  const voucherList = document.getElementById('gd-voucher-list');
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
  let memberId = '';
  let activeVoucherPreview = null;
  let voucherRequestId = 0;
  const selectedVoucherKey = () => memberId ? 'gocdesk:voucher:' + memberId : '';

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
      document.getElementById('gd-cart-total').textContent = money(
        Math.max(0, Number(subtotal) - Number(activeVoucherPreview?.voucherDiscountAmount || 0)),
      );
      const voucherDiscount = document.getElementById('gd-voucher-discount');
      if (voucherDiscount) voucherDiscount.textContent = activeVoucherPreview
        ? '−' + money(activeVoucherPreview.voucherDiscountAmount)
        : 'Chưa áp dụng';
      if (voucherClear) voucherClear.hidden = !activeVoucherPreview;
      const shippingFee = document.getElementById('gd-shipping-fee');
      if (shippingFee) shippingFee.textContent = 'Tính ở bước thanh toán';
      if (checkout) checkout.disabled = !sessionReady || quantity === 0;
      if (activeId?.startsWith('cart-qty-')) document.getElementById(activeId)?.focus();
    } catch {
      status.textContent = 'Chưa đọc được giỏ hàng. Hãy tải lại trang để thử lại.';
    }
  }

  function setVoucherStatus(message, state = '') {
    if (!voucherStatus) return;
    voucherStatus.textContent = message;
    if (state) voucherStatus.dataset.state = state;
    else delete voucherStatus.dataset.state;
  }

  function readSavedVoucher() {
    try { return selectedVoucherKey() ? sessionStorage.getItem(selectedVoucherKey()) : null; }
    catch { return null; }
  }

  function saveVoucher(code) {
    try { if (selectedVoucherKey()) sessionStorage.setItem(selectedVoucherKey(), code); } catch { /* Keep the current cart usable when storage is blocked. */ }
  }

  function forgetSavedVoucher() {
    try { if (selectedVoucherKey()) sessionStorage.removeItem(selectedVoucherKey()); } catch { /* Storage is optional; the server still validates checkout. */ }
  }

  function formatRequirement(voucher) {
    const amount = money(voucher.minimumOrderAmount);
    const value = voucher.discountType === 'percent'
      ? String(Number(voucher.discountValue)).replace(/\.0+$/, '') + '%'
      : money(voucher.discountValue);
    const cap = voucher.discountType === 'percent' && voucher.maximumDiscountAmount
      ? ' · tối đa ' + money(voucher.maximumDiscountAmount) : '';
    const validUntil = voucher.validUntil || voucher.expiresAt;
    const expiry = validUntil ? ' · Hạn ' + new Intl.DateTimeFormat('vi-VN').format(new Date(validUntil)) : '';
    return 'Giảm ' + value + cap + ' · đơn từ ' + amount + expiry;
  }

  function makeVoucherCard(voucher, owned) {
    const card = document.createElement('article');
    card.className = 'gd-voucher-card';
    const title = document.createElement('strong'); title.textContent = voucher.name;
    const code = document.createElement('code'); code.textContent = voucher.code;
    const details = document.createElement('span');
    details.textContent = (voucher.description ? voucher.description + ' · ' : '') + formatRequirement(voucher);
    const use = document.createElement('button'); use.type = 'button'; use.textContent = owned ? 'Dùng voucher' : 'Dùng mã';
    use.addEventListener('click', () => {
      if (!memberId) {
        setVoucherStatus('Đăng nhập tài khoản thành viên để áp dụng voucher.', 'error');
        window.location.assign('account.html?next=' + encodeURIComponent('cart.html'));
        return;
      }
      voucherInput.value = voucher.code;
      applyVoucher();
    });
    card.append(title, code, details);
    if (owned) {
      const copy = document.createElement('button'); copy.type = 'button'; copy.dataset.copyVoucher = '';
      copy.textContent = 'Sao chép mã';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(voucher.code);
          setVoucherStatus('Đã sao chép mã ' + voucher.code + '.', 'success');
        } catch {
          voucherInput.value = voucher.code;
          voucherInput.focus();
          voucherInput.select();
          setVoucherStatus('Không sao chép tự động được; mã đã được chọn để anh/chị sao chép thủ công.');
        }
      });
      card.append(copy);
    }
    card.append(use);
    return card;
  }

  async function loadVouchers() {
    if (!voucherList) return;
    voucherList.replaceChildren();
    try {
      const response = await globalThis.GocDeskApi.request('vouchers', { cache: 'no-store' });
      const payload = await globalThis.GocDeskApi.json(response);
      if (!response.ok) throw new Error(payload.message || 'Không tải được ưu đãi.');
      const publicVouchers = payload.data?.vouchers || [];
      const ownedVouchers = memberId
        ? await (async () => {
          const ownResponse = await globalThis.GocDeskApi.request('loyalty/vouchers', { cache: 'no-store' });
          const ownPayload = await globalThis.GocDeskApi.json(ownResponse);
          if (!ownResponse.ok) throw new Error(ownPayload.message || 'Không tải được voucher thành viên.');
          return ownPayload.data?.vouchers || [];
        })()
        : [];
      const ownedCodes = new Set(ownedVouchers.map((item) => item.code));
      for (const voucher of publicVouchers) {
        if (!ownedCodes.has(voucher.code)) voucherList.append(makeVoucherCard(voucher, false));
      }
      for (const voucher of ownedVouchers) {
        voucherList.append(makeVoucherCard(voucher, true));
      }
      if (!publicVouchers.length && !ownedVouchers.length) {
        const emptyOffers = document.createElement('p'); emptyOffers.textContent = 'Hiện chưa có voucher khả dụng.';
        voucherList.append(emptyOffers);
      }
    } catch (error) {
      const message = document.createElement('p'); message.textContent = error.message || 'Không tải được ưu đãi.';
      voucherList.append(message);
    }
  }

  async function applyVoucher({ persist = true } = {}) {
    const code = String(voucherInput?.value || '').trim().toUpperCase();
    if (!code) {
      setVoucherStatus('Nhập mã ưu đãi hoặc chọn một mã trong danh sách.', 'error');
      return;
    }
    if (!memberId) {
      setVoucherStatus('Đăng nhập tài khoản thành viên để áp dụng voucher.', 'error');
      return;
    }
    const requestId = ++voucherRequestId;
    voucherApply.disabled = true;
    activeVoucherPreview = null;
    render();
    setVoucherStatus('Đang kiểm tra voucher trên máy chủ…');
    try {
      const response = await globalThis.GocDeskApi.request('cart/voucher-preview', {
        method: 'POST', body: JSON.stringify({ voucherCode: code }),
      });
      const payload = await globalThis.GocDeskApi.json(response);
      if (requestId !== voucherRequestId) return;
      if (!response.ok) throw new Error(payload.message || 'Không thể áp dụng voucher.');
      activeVoucherPreview = payload.data?.preview;
      voucherInput.value = activeVoucherPreview?.voucher?.code || code;
      if (persist) saveVoucher(code);
      setVoucherStatus('Đã áp dụng ' + code + '. Tiền hàng sau giảm: ' + money(activeVoucherPreview.payableSubtotalAmount) + '.', 'success');
      render();
    } catch (error) {
      if (requestId !== voucherRequestId) return;
      activeVoucherPreview = null;
      if (persist) forgetSavedVoucher();
      setVoucherStatus(error.message || 'Không thể áp dụng voucher.', 'error');
      render();
    } finally {
      if (requestId === voucherRequestId) voucherApply.disabled = false;
    }
  }

  function clearVoucher(message = 'Đã bỏ voucher khỏi giỏ hàng.') {
    voucherRequestId += 1;
    activeVoucherPreview = null;
    forgetSavedVoucher();
    if (voucherInput) voucherInput.value = '';
    setVoucherStatus(message);
    render();
  }

  function invalidateVoucherForInput() {
    voucherRequestId += 1;
    voucherApply.disabled = false;
    const hadPreview = Boolean(activeVoucherPreview);
    activeVoucherPreview = null;
    forgetSavedVoucher();
    if (hadPreview) {
      setVoucherStatus('Mã đã thay đổi. Hãy áp dụng lại để kiểm tra điều kiện.');
      render();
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
  voucherApply?.addEventListener('click', () => applyVoucher());
  voucherClear?.addEventListener('click', () => clearVoucher());
  voucherInput?.addEventListener('input', invalidateVoucherForInput);
  voucherInput?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); applyVoucher(); } });
  localCart.subscribe(render);
  window.addEventListener('gocdesk:cart-updated', (event) => {
    if (event.detail?.member) {
      isMember = true; memberCart = event.detail.cart; sessionReady = true; render();
      if (voucherInput.value.trim()) applyVoucher();
    }
  });
  window.addEventListener('pageshow', render);

  try {
    const result = await globalThis.GocDeskMemberCart?.load();
    isMember = Boolean(result?.member);
    memberCart = result?.cart || null;
    const user = await globalThis.GocDeskMemberCart?.getMember();
    memberId = user?.role === 'member' ? String(user.id || '') : '';
    const requestedCode = new URL(window.location.href).searchParams.get('voucher');
    if (requestedCode && voucherInput) voucherInput.value = requestedCode.slice(0, 60);
    sessionReady = true;
    await loadVouchers();
    if (memberId) {
      const savedCode = requestedCode || readSavedVoucher();
      if (savedCode) { voucherInput.value = savedCode; await applyVoucher(); }
    }
  } catch (error) {
    sessionReady = false;
    status.textContent = error.message || 'Không thể kiểm tra giỏ thành viên. Hãy thử lại.';
  }
  render();
})(globalThis.GocDeskCatalog, globalThis.GocDeskCart);
