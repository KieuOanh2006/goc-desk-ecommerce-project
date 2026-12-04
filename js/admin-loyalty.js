(() => {
  const status = document.getElementById('loyalty-status');
  const forms = [...document.querySelectorAll('[data-rule-code]')];
  const tierForm = document.getElementById('loyalty-tier-form');
  const tierRows = document.getElementById('loyalty-tier-rows');
  const redemptionRows = document.getElementById('loyalty-redemption-rows');
  let currentUser = null;
  let tiers = [];
  if (!status || !window.GocDeskApi || !window.GDAdminAuth) return;

  const endpoint = (path) => window.GDAdminAuth.getApiEndpoint(path);

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  async function requestRules() {
    const response = await window.GocDeskApi.request(endpoint('admin/loyalty/rules'), { cache: 'no-store' });
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không tải được cấu hình Loyalty.');
    return payload.data?.rules || [];
  }

  async function requestAdminData(path, options) {
    const response = await window.GocDeskApi.request(endpoint(path), options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể tải dữ liệu Loyalty.');
    return payload.data || {};
  }

  function tierBenefitsText(value) {
    if (value == null) return '—';
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  function renderTiers() {
    tierRows.replaceChildren();
    if (!tiers.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.className = 'loyalty-empty'; cell.colSpan = 6; cell.textContent = 'Chưa cấu hình hạng thành viên.';
      row.append(cell); tierRows.append(row); return;
    }
    for (const tier of tiers) {
      const row = document.createElement('tr');
      const identity = document.createElement('td');
      const name = document.createElement('strong'); name.textContent = tier.name; identity.append(name);
      const code = document.createElement('small'); code.textContent = tier.code; identity.append(code); row.append(identity);
      const rank = document.createElement('td'); rank.textContent = String(tier.tierRank); row.append(rank);
      const threshold = document.createElement('td');
      threshold.textContent = tier.qualifyingSpendThreshold == null ? 'Không yêu cầu' : new Intl.NumberFormat('vi-VN').format(Number(tier.qualifyingSpendThreshold)) + ' ₫';
      row.append(threshold);
      const benefits = document.createElement('td'); benefits.textContent = tierBenefitsText(tier.benefits); row.append(benefits);
      const active = document.createElement('td'); active.textContent = tier.isActive ? 'Đang áp dụng' : 'Đã tắt'; row.append(active);
      const actions = document.createElement('td');
      const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = 'Chỉnh sửa'; edit.dataset.action = 'edit-tier'; edit.dataset.id = tier.id;
      const toggle = document.createElement('button'); toggle.type = 'button'; toggle.textContent = tier.isActive ? 'Tắt' : 'Bật'; toggle.dataset.action = 'toggle-tier'; toggle.dataset.id = tier.id;
      actions.append(edit, toggle); row.append(actions); tierRows.append(row);
    }
  }

  async function loadTiers() {
    const data = await requestAdminData('admin/loyalty/tiers', { cache: 'no-store' });
    tiers = data.tiers || [];
    renderTiers();
  }

  function resetTierForm() {
    tierForm.reset();
    delete tierForm.dataset.tierId;
    tierForm.elements.code.disabled = false;
    tierForm.elements.isActive.checked = true;
    document.getElementById('loyalty-tier-form-title').textContent = 'Thêm hạng';
    document.getElementById('loyalty-tier-save').textContent = 'Lưu hạng';
    document.getElementById('loyalty-tier-cancel').hidden = true;
  }

  function editTier(tier) {
    tierForm.dataset.tierId = tier.id;
    tierForm.elements.code.value = tier.code;
    tierForm.elements.code.disabled = true;
    tierForm.elements.name.value = tier.name;
    tierForm.elements.tierRank.value = String(tier.tierRank);
    tierForm.elements.qualifyingSpendThreshold.value = tier.qualifyingSpendThreshold ?? '';
    tierForm.elements.benefits.value = tier.benefits == null ? '' : JSON.stringify(tier.benefits, null, 2);
    tierForm.elements.isActive.checked = tier.isActive;
    document.getElementById('loyalty-tier-form-title').textContent = `Chỉnh sửa hạng ${tier.name}`;
    document.getElementById('loyalty-tier-save').textContent = 'Lưu thay đổi';
    document.getElementById('loyalty-tier-cancel').hidden = false;
    tierForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function loadRedemptions() {
    const filter = document.getElementById('loyalty-redemption-filter');
    const selectedStatus = filter.value;
    const data = await requestAdminData(`admin/loyalty/redemptions?status=${encodeURIComponent(selectedStatus)}`, { cache: 'no-store' });
    const redemptions = data.redemptions || [];
    redemptionRows.replaceChildren();
    if (!redemptions.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td'); cell.className = 'loyalty-empty'; cell.colSpan = 7;
      cell.textContent = selectedStatus === 'pending' ? 'Không có yêu cầu đang chờ giao.' : 'Chưa có yêu cầu đổi quà đã giao.';
      row.append(cell); redemptionRows.append(row); return;
    }
    const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
    for (const redemption of redemptions) {
      const row = document.createElement('tr');
      const redeemedAt = new Date(redemption.redeemedAt);
      const date = document.createElement('td'); date.textContent = Number.isNaN(redeemedAt.getTime()) ? redemption.redeemedAt : dateFormat.format(redeemedAt); row.append(date);
      const customer = document.createElement('td');
      const customerName = document.createElement('strong'); customerName.textContent = redemption.customer?.fullName || 'Thành viên'; customer.append(customerName);
      const customerEmail = document.createElement('small'); customerEmail.textContent = redemption.customer?.email || ''; customer.append(customerEmail); row.append(customer);
      const reward = document.createElement('td'); reward.textContent = redemption.rewardName; row.append(reward);
      const points = document.createElement('td'); points.textContent = new Intl.NumberFormat('vi-VN').format(Number(redemption.pointsSpent)); row.append(points);
      const voucher = document.createElement('td'); voucher.textContent = redemption.voucherCode || '—'; row.append(voucher);
      const state = document.createElement('td'); state.textContent = redemption.status === 'pending' ? 'Đang chờ' : 'Đã giao'; row.append(state);
      const actions = document.createElement('td');
      if (redemption.status === 'pending') {
        const fulfill = document.createElement('button'); fulfill.type = 'button'; fulfill.textContent = 'Xác nhận đã giao'; fulfill.dataset.action = 'fulfill'; fulfill.dataset.id = redemption.id;
        actions.append(fulfill);
      } else {
        actions.textContent = '—';
      }
      row.append(actions); redemptionRows.append(row);
    }
  }

  async function load() {
    try {
      currentUser = await window.GDAdminAuth.ready;
      if (!currentUser) return;
      if (currentUser.role === 'admin') {
        const rules = await requestRules();
        const byCode = new Map(rules.map((rule) => [rule.code, rule]));
        for (const form of forms) {
          const rule = byCode.get(form.dataset.ruleCode);
          if (!rule?.parameters) continue;
          for (const [name, value] of Object.entries(rule.parameters)) {
            const input = form.elements.namedItem(name);
            if (!input) continue;
            if (input.type === 'checkbox') input.checked = Boolean(value);
            else input.value = String(value);
          }
          const active = form.elements.namedItem('isActive');
          if (active?.type === 'checkbox') active.checked = rule.isActive !== false;
        }
        await loadTiers();
      } else {
        document.getElementById('loyalty-admin-heading').hidden = true;
        document.getElementById('loyalty-rule-grid').hidden = true;
        document.getElementById('loyalty-tier-settings').hidden = true;
      }
      await loadRedemptions();
      setStatus(currentUser.role === 'admin' ? 'Cấu hình đã tải từ database.' : 'Có thể xử lý giao quà theo quyền nhân viên hỗ trợ đơn hàng.');
    } catch (error) {
      setStatus(error.message || 'Không thể tải cấu hình. Hãy kiểm tra Backend và database.', true);
    }
  }

  tierForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!tierForm.reportValidity()) return;
    const form = tierForm;
    let benefits = null;
    try {
      if (form.elements.benefits.value.trim()) benefits = JSON.parse(form.elements.benefits.value);
    } catch {
      setStatus('Quyền lợi cần là JSON hợp lệ.', true); return;
    }
    const body = {
      name: form.elements.name.value.trim(),
      tierRank: Number(form.elements.tierRank.value),
      qualifyingSpendThreshold: form.elements.qualifyingSpendThreshold.value.trim() ? Number(form.elements.qualifyingSpendThreshold.value) : null,
      benefits,
      isActive: form.elements.isActive.checked,
    };
    const tierId = form.dataset.tierId;
    if (!tierId) body.code = form.elements.code.value.trim();
    const button = document.getElementById('loyalty-tier-save'); button.disabled = true;
    try {
      await requestAdminData(tierId ? `admin/loyalty/tiers/${encodeURIComponent(tierId)}` : 'admin/loyalty/tiers', {
        method: tierId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      resetTierForm(); await loadTiers(); setStatus('Đã lưu cấu hình hạng thành viên.');
    } catch (error) { setStatus(error.message || 'Không thể lưu hạng thành viên.', true); }
    finally { button.disabled = false; }
  });

  document.getElementById('loyalty-tier-cancel')?.addEventListener('click', resetTierForm);
  tierRows?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const tier = tiers.find((item) => item.id === button.dataset.id);
    if (!tier) return;
    if (button.dataset.action === 'edit-tier') { editTier(tier); return; }
    if (button.dataset.action === 'toggle-tier') {
      button.disabled = true;
      try {
        await requestAdminData(`admin/loyalty/tiers/${encodeURIComponent(tier.id)}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: !tier.isActive }),
        });
        await loadTiers(); setStatus(tier.isActive ? 'Đã tắt hạng thành viên.' : 'Đã bật hạng thành viên.');
      } catch (error) { setStatus(error.message || 'Không thể đổi trạng thái hạng.', true); }
    }
  });

  document.getElementById('loyalty-redemption-filter')?.addEventListener('change', async () => {
    try { await loadRedemptions(); } catch (error) { setStatus(error.message || 'Không tải được yêu cầu đổi quà.', true); }
  });
  redemptionRows?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action="fulfill"]');
    if (!button) return;
    button.disabled = true;
    try {
      await requestAdminData(`admin/loyalty/redemptions/${encodeURIComponent(button.dataset.id)}/fulfillment`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'fulfilled' }),
      });
      await loadRedemptions(); setStatus('Đã xác nhận hoàn tất giao quà.');
    } catch (error) { button.disabled = false; setStatus(error.message || 'Không thể cập nhật trạng thái giao quà.', true); }
  });

  for (const form of forms) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('button[type="submit"]');
      const parameters = Object.fromEntries([...form.querySelectorAll('input[type="number"]')].map((input) => [input.name, Number(input.value)]));
      const active = form.elements.namedItem('isActive');
      const body = { parameters };
      if (active?.type === 'checkbox') body.isActive = active.checked;
      button.disabled = true;
      try {
        const path = 'admin/loyalty/rules/' + encodeURIComponent(form.dataset.ruleCode);
        const response = await window.GocDeskApi.request(endpoint(path), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const payload = await window.GocDeskApi.json(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể lưu cấu hình.');
        setStatus('Đã lưu ' + (payload.data?.rule?.code || form.dataset.ruleCode) + ' vào database.');
      } catch (error) {
        setStatus(error.message || 'Không thể lưu cấu hình.', true);
      } finally {
        button.disabled = false;
      }
    });
  }

  load();
})();
