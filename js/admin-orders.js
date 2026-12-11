(() => {
  const statusNode = document.getElementById('orders-status');
  const listNode = document.getElementById('orders-list');
  const refresh = document.getElementById('orders-refresh');
  const paymentsStatus = document.getElementById('payments-status');
  const paymentsList = document.getElementById('payments-list');
  const paymentsRefresh = document.getElementById('payments-refresh');
  const paymentsFilter = document.getElementById('payments-filter');
  if (!statusNode || !listNode || !window.GocDeskApi || !window.GDAdminAuth) return;

  const transitions = { pending_confirmation: ['confirmed', 'cancelled'], confirmed: ['preparing', 'cancelled'], preparing: ['shipped', 'cancelled'], shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [] };
  const labels = { pending_confirmation: 'Chờ xác nhận', confirmed: 'Đã xác nhận', preparing: 'Đang chuẩn bị', shipped: 'Đang giao', delivered: 'Đã giao', cancelled: 'Đã hủy' };
  function setStatus(message, isError = false) { statusNode.textContent = message; statusNode.classList.toggle('is-error', isError); }
  function money(value) { try { return BigInt(String(value)).toLocaleString('vi-VN') + ' ₫'; } catch { return String(value) + ' ₫'; } }
  function date(value) { const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? '' : parsed.toLocaleString('vi-VN'); }
  function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  async function request(path, options) {
    const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint(path), options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload.data || {};
  }
  function render(orders) {
    listNode.replaceChildren();
    if (!orders.length) { listNode.append(el('div', 'orders-empty', 'Chưa có đơn hàng.')); return; }
    for (const order of orders) {
      const card = el('article', 'order-admin-card');
      const header = el('div', 'order-admin-header');
      const title = el('div'); title.append(el('h2', '', 'Đơn ' + order.orderNumber), el('div', 'order-admin-meta', date(order.placedAt) + ' · ' + (labels[order.status] || order.status)));
      header.append(title, el('div', 'order-admin-total', money(order.totalAmount)));
      const details = el('div', 'order-admin-grid');
      const address = el('div', 'order-admin-address');
      address.append(el('strong', '', order.customerName + ' · ' + order.customerPhone));
      address.append(document.createTextNode([order.address?.addressLine, order.address?.ward, order.address?.district, order.address?.province].filter(Boolean).join(', ')));
      if (order.customerEmail) address.append(el('div', '', order.customerEmail));
      if (order.customerNote) address.append(el('div', '', 'Ghi chú khách: ' + order.customerNote));
      const items = el('ul', 'order-admin-items');
      for (const item of order.items || []) items.append(el('li', '', `${item.productName} · ${item.colorName || item.sku} · ${item.quantity} × ${money(item.unitPrice)}`));
      details.append(address, items); card.append(header, details);
      if (order.status === 'preparing' && order.items?.length) {
        const serialForm = el('form', 'order-admin-tools order-serial-form');
        serialForm.append(el('h3', '', 'Gán Serial / IMEI trước khi giao'));
        const assignments = [];
        for (const item of order.items) {
          const label = el('label', '', `${item.productName} · ${item.colorName || item.sku} — ${item.quantity} thiết bị, bảo hành ${item.warrantyMonths || 12} tháng`);
          const input = document.createElement('textarea');
          input.rows = Math.min(6, Math.max(2, Number(item.quantity) + 1));
          input.maxLength = 7000;
          input.required = true;
          input.placeholder = 'Mỗi dòng một mã Serial / IMEI';
          input.value = (item.serialNumbers || []).join('\n');
          label.append(input);
          serialForm.append(label);
          assignments.push({ item, input });
        }
        const saveSerials = el('button', '', 'Lưu Serial / IMEI'); saveSerials.type = 'submit';
        serialForm.append(saveSerials);
        serialForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          const body = { assignments: assignments.map(({ item, input }) => ({
            orderItemId: item.id,
            serialNumbers: input.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean),
          })) };
          if (body.assignments.some(({ serialNumbers }, index) => serialNumbers.length !== Number(assignments[index].item.quantity))) {
            setStatus('Nhập đúng một mã Serial / IMEI cho từng thiết bị của mỗi dòng sản phẩm.', true);
            return;
          }
          saveSerials.disabled = true;
          try {
            const result = await request(`admin/orders/${encodeURIComponent(order.id)}/serials`, {
              method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
            });
            setStatus(`Đã lưu ${result.assignment?.assignedUnits || 0} mã Serial / IMEI cho đơn ${order.orderNumber}.`);
            await load();
          } catch (error) { setStatus(error.message, true); }
          finally { saveSerials.disabled = false; }
        });
        card.append(serialForm);
      }
      const actions = transitions[order.status] || [];
      if (actions.length) {
        const form = el('form', 'order-admin-tools');
        const statusLabel = el('label', '', 'Chuyển trạng thái');
        const select = document.createElement('select'); select.name = 'status'; select.required = true; select.add(new Option('Chọn bước tiếp theo', ''));
        for (const action of actions) select.add(new Option(labels[action], action)); statusLabel.append(select);
        const noteLabel = el('label', '', 'Ghi chú nội bộ');
        const note = document.createElement('input'); note.name = 'note'; note.maxLength = 500; note.placeholder = 'Không bắt buộc'; noteLabel.append(note);
        const submit = el('button', '', 'Cập nhật'); submit.type = 'submit'; form.append(statusLabel, noteLabel, submit);
        form.addEventListener('submit', async (event) => {
          event.preventDefault(); if (!select.value) return; submit.disabled = true;
          try {
            await request('admin/orders/' + encodeURIComponent(order.id) + '/status', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: select.value, note: note.value || undefined }) });
            setStatus('Đã cập nhật đơn ' + order.orderNumber + '.'); await load();
          } catch (error) { setStatus(error.message, true); } finally { submit.disabled = false; }
        });
        card.append(form);
      }
      listNode.append(card);
    }
  }
  function renderPayments(payments) {
    if (!paymentsList) return;
    paymentsList.replaceChildren();
    if (!payments.length) { paymentsList.append(el('div', 'orders-empty', 'Không có giao dịch phù hợp.')); return; }
    for (const payment of payments) {
      const card = el('article', 'payment-lookup-card');
      const header = el('div', 'payment-lookup-header');
      const title = el('div');
      title.append(el('h3', '', `Đơn ${payment.orderNumber}`), el('p', 'order-admin-meta', `${payment.provider.toUpperCase()} · ${payment.status} · ${date(payment.initiatedAt)}`));
      header.append(title, el('strong', '', money(payment.amount)));
      const details = el('dl', 'payment-lookup-details');
      const values = [
        ['Mã tham chiếu', payment.merchantReference || '—'],
        ['Mã giao dịch cổng', payment.providerTransactionId || 'Chưa có'],
        ['Mã phản hồi', payment.responseCode || '—'],
        ['Trạng thái đơn', `${labels[payment.orderStatus] || payment.orderStatus} · ${payment.paymentStatus}`],
        ['Khách hàng', `${payment.customerName || ''} · ${payment.customerEmail || ''}`],
        ['Hoàn tất lúc', date(payment.completedAt) || 'Chưa hoàn tất'],
      ];
      for (const [label, value] of values) details.append(el('dt', '', label), el('dd', '', value));
      card.append(header, details);
      if (payment.reviewRequired) card.append(el('p', 'payment-review-flag', 'Cần nhân viên kiểm tra thủ công trước khi xử lý tiếp.'));
      if (payment.failureMessage) card.append(el('p', 'payment-failure-message', payment.failureMessage));
      paymentsList.append(card);
    }
  }
  async function loadPayments() {
    if (!paymentsStatus || !paymentsList) return;
    paymentsStatus.classList.remove('is-error');
    if (paymentsRefresh) paymentsRefresh.disabled = true;
    paymentsStatus.textContent = 'Đang tải giao dịch thanh toán…';
    try {
      await window.GDAdminAuth.ready;
      const query = new URLSearchParams();
      const formData = paymentsFilter ? new FormData(paymentsFilter) : null;
      if (formData?.get('q')) query.set('q', String(formData.get('q')).trim());
      if (formData?.get('status')) query.set('status', String(formData.get('status')));
      const data = await request(`admin/payments?${query}`, { cache: 'no-store' });
      const payments = data.payments || [];
      renderPayments(payments);
      paymentsStatus.textContent = payments.length ? `Đã tải ${payments.length} giao dịch từ database.` : 'Không có giao dịch phù hợp.';
    } catch (error) {
      paymentsList.replaceChildren();
      paymentsStatus.textContent = error.message || 'Không thể tải giao dịch thanh toán.';
      paymentsStatus.classList.add('is-error');
    } finally { if (paymentsRefresh) paymentsRefresh.disabled = false; }
  }
  async function load() {
    refresh.disabled = true;
    try { await window.GDAdminAuth.ready; const data = await request('admin/orders', { cache: 'no-store' }); const orders = data.orders || []; render(orders); setStatus(orders.length ? `Đã tải ${orders.length} đơn hàng.` : 'Chưa có đơn hàng.'); }
    catch (error) { setStatus(error.message || 'Không thể tải đơn hàng.', true); } finally { refresh.disabled = false; }
  }
  refresh.addEventListener('click', load); load();
  paymentsRefresh?.addEventListener('click', loadPayments);
  paymentsFilter?.addEventListener('submit', (event) => { event.preventDefault(); loadPayments(); });
  loadPayments();
})();
