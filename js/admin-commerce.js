(() => {
  const status = document.getElementById('commerce-status');
  const shippingList = document.getElementById('shipping-list');
  const voucherList = document.getElementById('voucher-list');
  const rewardList = document.getElementById('reward-list');
  const shippingForm = document.getElementById('shipping-form');
  const voucherForm = document.getElementById('voucher-form');
  const rewardForm = document.getElementById('reward-form');
  const voucherField = document.getElementById('reward-voucher-field');
  if (!status || !shippingForm || !window.GocDeskApi || !window.GDAdminAuth) return;

  const api = window.GocDeskApi;
  const endpoint = (path) => window.GDAdminAuth.getApiEndpoint(path);
  const state = { rates: [], vouchers: [], rewards: [] };

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function money(value) {
    try { return BigInt(String(value).replace(/\.0+$/, '')).toLocaleString('vi-VN') + ' ₫'; }
    catch { return String(value) + ' ₫'; }
  }

  async function request(path, options = {}) {
    const response = await api.request(endpoint(path), options);
    const payload = await api.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể tải hoặc lưu cấu hình.');
    return payload.data || {};
  }

  function button(label, action, data) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.dataset.action = action;
    element.dataset.id = data.id;
    return element;
  }

  function statusPill(active) {
    const pill = document.createElement('span');
    pill.className = 'commerce-pill' + (active ? '' : ' is-off');
    pill.textContent = active ? 'Đang bật' : 'Đang ẩn';
    return pill;
  }

  function renderRates() {
    shippingList.replaceChildren();
    if (!state.rates.length) {
      const row = shippingList.insertRow();
      const cell = row.insertCell(); cell.colSpan = 5; cell.textContent = 'Chưa cấu hình khu vực giao hàng.';
      return;
    }
    for (const rate of state.rates) {
      const row = shippingList.insertRow();
      row.insertCell().textContent = rate.regionName;
      row.insertCell().textContent = rate.regionCode;
      const fee = document.createElement('input');
      fee.type = 'number'; fee.min = '0'; fee.step = '1'; fee.value = String(rate.shippingFee).replace(/\.0+$/, '');
      fee.setAttribute('aria-label', 'Phí giao hàng ' + rate.regionName);
      const actions = row.insertCell(); actions.append(fee);
      const validity = [rate.validFrom, rate.validUntil].filter(Boolean).join(' – ') || 'Không giới hạn thời gian';
      row.insertCell().textContent = validity;
      const buttons = row.insertCell(); buttons.className = 'commerce-row-actions';
      buttons.append(button('Lưu phí', 'save-rate', { id: rate.id }), button(rate.isActive ? 'Ẩn' : 'Bật', 'toggle-rate', { id: rate.id }));
      buttons.dataset.fee = '';
      buttons.querySelector('[data-action="save-rate"]').dataset.value = fee.value;
      fee.addEventListener('input', () => { buttons.querySelector('[data-action="save-rate"]').dataset.value = fee.value; });
    }
  }

  function renderVouchers() {
    voucherList.replaceChildren();
    const available = state.vouchers.filter((voucher) => voucher.status === 'active');
    const select = rewardForm.elements.namedItem('voucherId');
    const selected = select.value;
    select.replaceChildren(new Option('Chọn voucher', ''));
    for (const voucher of available) select.add(new Option(voucher.code + ' · ' + voucher.name, voucher.id));
    if (available.some((voucher) => voucher.id === selected)) select.value = selected;
    if (!state.vouchers.length) {
      const row = voucherList.insertRow(); const cell = row.insertCell(); cell.colSpan = 6; cell.textContent = 'Chưa có voucher.';
      return;
    }
    for (const voucher of state.vouchers) {
      const row = voucherList.insertRow();
      const info = row.insertCell();
      const code = document.createElement('strong'); code.textContent = voucher.code;
      const name = document.createElement('div'); name.className = 'commerce-muted'; name.textContent = voucher.name;
      info.append(code, name);
      row.insertCell().textContent = voucher.discountType === 'percent'
        ? String(voucher.discountValue).replace(/\.0+$/, '') + '%'
        : money(voucher.discountValue);
      row.insertCell().textContent = String(voucher.validFrom) + ' – ' + String(voucher.validUntil);
      row.insertCell().textContent = voucher.isPublic ? 'Công khai' : 'Cấp riêng';
      row.insertCell().append(statusPill(voucher.status === 'active'));
      const actions = row.insertCell(); actions.className = 'commerce-row-actions';
      actions.append(button(voucher.status === 'active' ? 'Ẩn' : 'Bật', 'toggle-voucher', { id: voucher.id }));
    }
  }

  function renderRewards() {
    rewardList.replaceChildren();
    if (!state.rewards.length) {
      const row = rewardList.insertRow(); const cell = row.insertCell(); cell.colSpan = 6; cell.textContent = 'Chưa có phần thưởng.';
      return;
    }
    for (const reward of state.rewards) {
      const row = rewardList.insertRow();
      row.insertCell().textContent = reward.name;
      row.insertCell().textContent = reward.type === 'voucher' ? 'Voucher' : 'Quà tặng';
      row.insertCell().textContent = String(reward.pointsCost) + ' điểm';
      row.insertCell().textContent = reward.voucherCode || '—';
      row.insertCell().append(statusPill(reward.isActive));
      const actions = row.insertCell(); actions.className = 'commerce-row-actions';
      actions.append(button(reward.isActive ? 'Ẩn' : 'Bật', 'toggle-reward', { id: reward.id }));
    }
  }

  async function loadAll() {
    try {
      await window.GDAdminAuth.ready;
      const [rates, vouchers, rewards] = await Promise.all([
        request('admin/commerce/shipping-rates'),
        request('admin/commerce/vouchers'),
        request('admin/commerce/rewards'),
      ]);
      state.rates = rates.shippingRates || [];
      state.vouchers = vouchers.vouchers || [];
      state.rewards = rewards.rewards || [];
      renderRates(); renderVouchers(); renderRewards();
      setStatus('Đã tải cấu hình giao hàng, voucher và phần thưởng từ database.');
    } catch (error) {
      setStatus(error.message || 'Không thể tải cấu hình. Hãy kiểm tra backend và database.', true);
    }
  }

  async function submitForm(form, path, mapBody, successMessage) {
    if (!form.reportValidity()) return;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mapBody(new FormData(form))) });
      form.reset();
      if (form === rewardForm) rewardForm.elements.namedItem('type').dispatchEvent(new Event('change'));
      await loadAll();
      setStatus(successMessage);
    } catch (error) { setStatus(error.message, true); }
    finally { submit.disabled = false; }
  }

  shippingForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitForm(shippingForm, 'admin/commerce/shipping-rates', (form) => ({
      regionCode: form.get('regionCode'), regionName: form.get('regionName'), shippingFee: Number(form.get('shippingFee')),
      validFrom: form.get('validFrom') || null, validUntil: form.get('validUntil') || null,
    }), 'Đã thêm khu vực giao hàng.');
  });

  voucherForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitForm(voucherForm, 'admin/commerce/vouchers', (form) => ({
      code: form.get('code'), name: form.get('name'), description: form.get('description') || null,
      discountType: form.get('discountType'), discountValue: Number(form.get('discountValue')),
      minimumOrderAmount: Number(form.get('minimumOrderAmount')),
      maximumDiscountAmount: form.get('maximumDiscountAmount') === '' ? null : Number(form.get('maximumDiscountAmount')),
      validFrom: form.get('validFrom'), validUntil: form.get('validUntil'),
      totalUsageLimit: form.get('totalUsageLimit') === '' ? null : Number(form.get('totalUsageLimit')),
      perUserUsageLimit: form.get('perUserUsageLimit') === '' ? null : Number(form.get('perUserUsageLimit')),
      isPublic: form.get('isPublic') === 'on',
    }), 'Đã tạo voucher.');
  });

  rewardForm.elements.namedItem('type').addEventListener('change', (event) => {
    const isVoucher = event.target.value === 'voucher';
    voucherField.hidden = !isVoucher;
    rewardForm.elements.namedItem('voucherId').required = isVoucher;
  });
  rewardForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitForm(rewardForm, 'admin/commerce/rewards', (form) => ({
      name: form.get('name'), description: form.get('description') || null, type: form.get('type'),
      pointsCost: Number(form.get('pointsCost')), voucherId: form.get('voucherId') || undefined,
    }), 'Đã thêm phần thưởng.');
  });

  document.addEventListener('click', async (event) => {
    const control = event.target.closest('button[data-action]');
    if (!control) return;
    const { action, id } = control.dataset;
    control.disabled = true;
    try {
      if (action === 'save-rate') {
        const fee = Number(control.dataset.value);
        if (!Number.isSafeInteger(fee) || fee < 0) throw new Error('Phí giao hàng cần là số nguyên không âm.');
        await request('admin/commerce/shipping-rates/' + encodeURIComponent(id), {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shippingFee: fee }),
        });
      } else if (action === 'toggle-rate') {
        const item = state.rates.find((rate) => rate.id === id);
        await request('admin/commerce/shipping-rates/' + encodeURIComponent(id), {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: !item.isActive }),
        });
      } else if (action === 'toggle-voucher') {
        const item = state.vouchers.find((voucher) => voucher.id === id);
        await request('admin/commerce/vouchers/' + encodeURIComponent(id), {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: item.status === 'active' ? 'hidden' : 'active' }),
        });
      } else if (action === 'toggle-reward') {
        const item = state.rewards.find((reward) => reward.id === id);
        await request('admin/commerce/rewards/' + encodeURIComponent(id), {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: !item.isActive }),
        });
      }
      await loadAll();
    } catch (error) { setStatus(error.message || 'Không thể cập nhật.', true); }
    finally { control.disabled = false; }
  });

  rewardForm.elements.namedItem('type').dispatchEvent(new Event('change'));
  loadAll();
})();
