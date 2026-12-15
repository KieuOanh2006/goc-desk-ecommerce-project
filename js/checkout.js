(async () => {
  const status = document.getElementById('checkout-status');
  const content = document.getElementById('checkout-content');
  const form = document.getElementById('checkout-form');
  const quoteButton = document.getElementById('checkout-quote');
  const submitButton = document.getElementById('checkout-submit');
  const vnpayChoice = document.querySelector('[data-vnpay-choice]');
  const vnpayStatus = document.querySelector('[data-vnpay-status]');
  const itemsRoot = document.getElementById('checkout-items');
  const quoteStatus = document.getElementById('quote-status');
  if (!status || !form || !globalThis.GocDeskApi || !globalThis.GocDeskMemberCart) return;

  let quotedInput = '';
  let quoteId = '';
  let idempotencyKey = '';

  function setStatus(element, message, isError = false) {
    element.textContent = message;
    element.classList.toggle('is-error', isError);
  }

  function formatMoney(value) {
    const text = String(value ?? '').replace(/\.0+$/, '');
    const amount = text.replace(/\.\d+$/, '');
    if (!/^\d+$/.test(amount)) return text + ' ₫';
    return BigInt(amount).toLocaleString('vi-VN') + ' ₫';
  }

  async function request(path, options) {
    const response = await globalThis.GocDeskApi.request(path, options);
    const payload = await globalThis.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload.data;
  }

  function currentInput() {
    const data = new FormData(form);
    const points = Number(data.get('pointsToRedeem') || 0);
    if (!Number.isSafeInteger(points) || points < 0) throw new Error('Số điểm dùng phải là số nguyên không âm.');
    return {
      shippingRateId: String(data.get('shippingRateId') || ''),
      paymentMethod: String(data.get('paymentMethod') || 'cash_on_delivery'),
      ...(String(data.get('voucherCode') || '').trim()
        ? { voucherCode: String(data.get('voucherCode')).trim().toUpperCase() }
        : {}),
      pointsToRedeem: points,
    };
  }

  function renderCart(cart) {
    itemsRoot.replaceChildren();
    if (!cart.items.length) {
      const message = document.createElement('p');
      message.textContent = 'Giỏ hàng chưa có sản phẩm.';
      itemsRoot.append(message);
      return;
    }
    for (const item of cart.items) {
      const line = document.createElement('div'); line.className = 'checkout-item';
      const label = document.createElement('span');
      label.textContent = item.productName + ' · ' + item.colorName + ' × ' + item.quantity;
      const total = document.createElement('strong'); total.textContent = formatMoney(item.lineTotal);
      line.append(label, total); itemsRoot.append(line);
    }
  }

  async function loadMemberData() {
    const member = await globalThis.GocDeskMemberCart.getMember(true);
    if (member?.role !== 'member') {
      window.location.replace('account.html?next=checkout');
      return;
    }
    const [cartResult, ratesResult, profileResult, addressesResult, methodsResult] = await Promise.all([
      globalThis.GocDeskMemberCart.load(),
      request('shipping-rates'),
      request('users/me'),
      request('users/me/addresses'),
      request('payments/methods'),
    ]);
    const cart = cartResult.cart;
    if (!cart?.items?.length) throw new Error('Giỏ hàng đang trống. Hãy thêm sản phẩm trước khi thanh toán.');
    renderCart(cart);
    const vnpayMethod = (methodsResult.methods || []).find((item) => item.code === 'vnpay');
    if (vnpayChoice && vnpayStatus) {
      const vnpayInput = vnpayChoice.querySelector('input');
      vnpayInput.disabled = !vnpayMethod?.available;
      vnpayChoice.classList.toggle('is-unavailable', !vnpayMethod?.available);
      vnpayStatus.textContent = vnpayMethod?.available
        ? 'Thanh toán trực tuyến qua môi trường VNPAY Sandbox.'
        : 'VNPAY Sandbox chưa được cấu hình trên máy chủ.';
    }
    const rateSelect = form.elements.shippingRateId;
    const rates = ratesResult.shippingRates || [];
    if (!rates.length) throw new Error('Chưa có khu vực giao hàng được cấu hình. Admin cần thêm phí giao hàng trước khi đặt đơn.');
    for (const rate of rates) {
      const option = document.createElement('option');
      option.value = rate.id;
      option.textContent = rate.regionName + ' · ' + formatMoney(rate.shippingFee);
      rateSelect.add(option);
    }
    const profile = profileResult.profile;
    form.elements.recipientName.value = profile?.fullName || '';
    form.elements.phone.value = profile?.phone || '';
    const addressSelect = document.getElementById('saved-address');
    const addresses = addressesResult.addresses || [];
    for (const address of addresses) {
      const option = document.createElement('option');
      option.value = address.id;
      option.textContent = address.recipientName + ' · ' + address.province + ' · ' + address.addressLine;
      addressSelect.add(option);
    }
    addressSelect.addEventListener('change', () => {
      const selected = addresses.find((address) => address.id === addressSelect.value);
      if (!selected) return;
      form.elements.recipientName.value = selected.recipientName;
      form.elements.phone.value = selected.phone;
      form.elements.addressLine.value = selected.addressLine;
      form.elements.ward.value = selected.ward || '';
      form.elements.province.value = selected.province;
      invalidateQuote();
    });
    content.hidden = false;
    setStatus(status, 'Giỏ thành viên đã tải. Chọn khu vực giao hàng rồi kiểm tra tổng tiền.');
  }

  function renderQuote(quote) {
    document.getElementById('quote-subtotal').textContent = formatMoney(quote.subtotalAmount);
    document.getElementById('quote-voucher').textContent = quote.voucherDiscountAmount === '0.00'
      ? 'Không áp dụng' : '−' + formatMoney(quote.voucherDiscountAmount);
    document.getElementById('quote-points').textContent = quote.pointsDiscountAmount === '0.00'
      ? 'Không dùng điểm' : '−' + formatMoney(quote.pointsDiscountAmount) + ' · ' + quote.pointsToRedeem + ' điểm';
    document.getElementById('quote-shipping').textContent = formatMoney(quote.shippingRate.fee);
    document.getElementById('quote-total').textContent = formatMoney(quote.totalAmount);
  }

  function invalidateQuote() {
    quotedInput = '';
    submitButton.disabled = true;
    document.getElementById('quote-total').textContent = 'Kiểm tra lại tổng tiền';
    setStatus(quoteStatus, '');
  }

  function updateSubmitLabel() {
    submitButton.textContent = form.elements.paymentMethod.value === 'vnpay'
      ? 'Tiếp tục đến VNPAY Sandbox' : 'Đặt hàng COD';
  }

  async function handlePaymentReturn(orderId) {
    const member = await globalThis.GocDeskMemberCart.getMember(true);
    if (member?.role !== 'member') {
      window.location.replace(`account.html?next=${encodeURIComponent(`checkout.html?payment=returned&orderId=${orderId}`)}`);
      return;
    }
    let payment;
    try {
      payment = await request(`orders/${encodeURIComponent(orderId)}/payment/reconcile`, { method: 'POST' });
    } catch {
      payment = await request(`orders/${encodeURIComponent(orderId)}/payment`);
    }
    renderPaymentReturn(payment.payment || payment, orderId);
  }

  function renderPaymentReturn(payment, orderId) {
    const card = document.createElement('section'); card.className = 'checkout-success';
    const paid = payment.orderPaymentStatus === 'paid' || payment.paymentStatus === 'succeeded';
    const failed = ['failed', 'cancelled'].includes(payment.paymentStatus);
    const heading = document.createElement('h2');
    heading.textContent = paid ? 'Thanh toán đã được xác nhận' : failed ? 'Giao dịch chưa thành công' : 'Đang chờ xác nhận thanh toán';
    const copy = document.createElement('p');
    copy.textContent = paid
      ? 'Đơn hàng đã được ghi nhận. Bạn có thể theo dõi xử lý trong tài khoản.'
      : failed
        ? 'Giỏ hàng vẫn được giữ. Hãy kiểm tra lại sản phẩm trước khi đặt đơn mới.'
        : 'Website đã nhận bạn quay lại từ VNPAY. Trạng thái đơn chỉ được cập nhật sau khi máy chủ xác minh với cổng thanh toán.';
    const number = document.createElement('p'); number.textContent = `Mã đơn: ${payment.orderNumber || orderId}`;
    const link = document.createElement('a'); link.href = 'account.html'; link.textContent = 'Xem đơn hàng trong tài khoản';
    card.append(heading, copy, number);
    if (payment.paymentUrl && payment.paymentStatus === 'pending') {
      const payAgain = document.createElement('a'); payAgain.href = payment.paymentUrl; payAgain.textContent = 'Mở lại trang thanh toán VNPAY';
      card.append(payAgain);
    }
    if (!paid && !failed) {
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Kiểm tra trạng thái';
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        try {
          const response = await request(`orders/${encodeURIComponent(orderId)}/payment/reconcile`, { method: 'POST' });
          renderPaymentReturn(response.payment || response, orderId);
        } catch (error) { setStatus(status, error.message || 'Chưa thể kiểm tra trạng thái thanh toán.', true); retry.disabled = false; }
      });
      card.append(retry);
    }
    card.append(link);
    content.replaceChildren(card);
    setStatus(status, paid ? 'Máy chủ xác nhận thanh toán thành công.' : 'Trạng thái lấy từ máy chủ; trang trả về không xác nhận giao dịch.', !paid && failed);
  }

  quoteButton.addEventListener('click', async () => {
    if (!form.reportValidity()) return;
    quoteButton.disabled = true;
    submitButton.disabled = true;
    try {
      const input = currentInput();
      const quote = await request('orders/quote', { method: 'POST', body: JSON.stringify(input) });
      renderQuote(quote.quote);
      quoteId = quote.quote.quoteId;
      idempotencyKey = '';
      quotedInput = JSON.stringify(input);
      submitButton.disabled = false;
      setStatus(quoteStatus, 'Giá, tồn kho, voucher, điểm và phương thức thanh toán đã được máy chủ kiểm tra.');
    } catch (error) {
      quotedInput = '';
      setStatus(quoteStatus, error.message || 'Không thể kiểm tra tổng tiền.', true);
    } finally {
      quoteButton.disabled = false;
    }
  });

  form.addEventListener('input', (event) => {
    if (!event.target.closest('#saved-address')) invalidateQuote();
  });
  form.addEventListener('change', invalidateQuote);
  for (const choice of form.querySelectorAll('input[name="paymentMethod"]')) choice.addEventListener('change', updateSubmitLabel);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (quotedInput !== JSON.stringify(currentInput())) {
      setStatus(quoteStatus, 'Thông tin đã thay đổi. Hãy kiểm tra lại tổng tiền trước khi đặt.', true);
      submitButton.disabled = true;
      return;
    }
    submitButton.disabled = true;
    quoteButton.disabled = true;
    const data = new FormData(form);
    const input = currentInput();
    if (!quoteId) {
      submitButton.disabled = true;
      setStatus(quoteStatus, 'Báo giá đã hết hạn hoặc chưa sẵn sàng. Hãy kiểm tra lại tổng tiền.', true);
      return;
    }
    idempotencyKey ||= globalThis.crypto.randomUUID().replaceAll('-', '');
    input.quoteId = quoteId;
    input.idempotencyKey = idempotencyKey;
    input.address = {
      recipientName: String(data.get('recipientName')).trim(),
      phone: String(data.get('phone')).trim(),
      addressLine: String(data.get('addressLine')).trim(),
      ward: String(data.get('ward') || '').trim() || null,
      province: String(data.get('province')).trim(),
    };
    const customerNote = String(data.get('customerNote') || '').trim();
    if (customerNote) input.customerNote = customerNote;
    try {
      const member = await globalThis.GocDeskMemberCart.getMember();
      const result = await request('orders', { method: 'POST', body: JSON.stringify(input) });
      if (member?.id) {
        try { sessionStorage.removeItem('gocdesk:voucher:' + member.id); } catch { /* Checkout already succeeded; session storage is optional. */ }
      }
      if (result.order.paymentMethod === 'vnpay') {
        if (result.order.paymentAttempt?.paymentUrl) {
          setStatus(status, 'Đơn đang chờ thanh toán. Đang chuyển sang VNPAY Sandbox…');
          window.location.assign(result.order.paymentAttempt.paymentUrl);
        } else {
          renderPaymentReturn({
            orderNumber: result.order.orderNumber,
            orderPaymentStatus: result.order.paymentStatus,
            paymentStatus: result.order.paymentStatus,
            paymentUrl: null,
          }, result.order.id);
        }
      } else renderSuccess(result.order);
    } catch (error) {
      setStatus(quoteStatus, error.message || 'Không thể tạo đơn hàng.', true);
      submitButton.disabled = false;
      quoteButton.disabled = false;
    }
  });

  function renderSuccess(order) {
    form.hidden = true;
    const card = document.createElement('section'); card.className = 'checkout-success';
    const heading = document.createElement('h2'); heading.textContent = 'Đã ghi nhận đơn COD';
    const number = document.createElement('p'); number.textContent = 'Mã đơn: ' + order.orderNumber;
    const total = document.createElement('p'); total.textContent = 'Tổng thanh toán: ' + formatMoney(order.totalAmount);
    const link = document.createElement('a'); link.href = 'account.html'; link.textContent = 'Xem đơn hàng trong tài khoản';
    card.append(heading, number, total, link);
    content.replaceChildren(card, document.querySelector('.checkout-summary'));
    setStatus(status, 'Đơn hàng đã được lưu. Bạn có thể theo dõi trạng thái trong tài khoản.');
  }

  try {
    const returnParams = new URL(window.location.href).searchParams;
    if (returnParams.get('payment') === 'returned' && /^[1-9]\d{0,19}$/.test(returnParams.get('orderId') || '')) {
      await handlePaymentReturn(returnParams.get('orderId'));
      return;
    }
    if (returnParams.get('payment') === 'unverified') {
      setStatus(status, 'Không xác minh được dữ liệu trả về từ cổng thanh toán. Hãy đăng nhập để kiểm tra đơn trong tài khoản.', true);
      return;
    }
    const retainedCount = Number(sessionStorage.getItem('gocdesk:cart-merge-notice') || 0);
    sessionStorage.removeItem('gocdesk:cart-merge-notice');
    await loadMemberData();
    const member = await globalThis.GocDeskMemberCart.getMember();
    const savedVoucher = member?.role === 'member'
      ? (() => { try { return sessionStorage.getItem('gocdesk:voucher:' + member.id); } catch { return null; } })()
      : null;
    if (savedVoucher && form.elements.voucherCode) form.elements.voucherCode.value = savedVoucher;
    updateSubmitLabel();
    if (retainedCount > 0) {
      setStatus(status, `Đã giữ lại ${retainedCount} dòng giỏ cũ trên thiết bị vì chưa đối chiếu được với sản phẩm hiện bán. Những dòng này chưa được đưa vào thanh toán.`, true);
    }
  } catch (error) {
    setStatus(status, error.message || 'Không thể tải dữ liệu thanh toán.', true);
  }
})();
