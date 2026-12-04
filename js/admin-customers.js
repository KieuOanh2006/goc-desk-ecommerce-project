(() => {
  const byId = (id) => document.getElementById(id);
  const status = byId('customers-status');
  const rows = byId('customers-rows');
  const searchForm = byId('customers-search');
  const queryInput = byId('customers-query');
  const detail = byId('customer-detail');
  const previous = byId('customers-prev');
  const next = byId('customers-next');
  const refresh = byId('customers-refresh');
  if (!status || !rows || !window.GocDeskApi || !window.GDAdminAuth) return;

  const state = { customers: [], selectedId: '', q: '', page: 1, limit: 20, totalItems: 0, totalPages: 0 };
  function announce(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }
  function text(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = String(value ?? '');
    return element;
  }
  function money(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount) : '—';
  }
  function date(value) {
    const parsed = value ? new Date(value) : null;
    return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleDateString('vi-VN') : '—';
  }
  async function request(path) {
    const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint(path), { cache: 'no-store' });
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể tải hồ sơ khách hàng.');
    return payload.data || {};
  }
  function renderRows() {
    rows.replaceChildren();
    if (!state.customers.length) {
      const row = document.createElement('tr');
      const cell = text('td', 'customers-empty', 'Không có thành viên khớp tìm kiếm.');
      cell.colSpan = 5; row.append(cell); rows.append(row); return;
    }
    for (const customer of state.customers) {
      const row = document.createElement('tr');
      row.className = 'customers-row' + (customer.id === state.selectedId ? ' is-active' : '');
      row.dataset.customerId = customer.id;
      const nameCell = document.createElement('td'); nameCell.dataset.label = 'Thành viên';
      const button = document.createElement('button'); button.type = 'button'; button.dataset.customerId = customer.id;
      button.append(text('strong', '', customer.fullName), text('small', '', '#' + customer.id)); nameCell.append(button);
      const contact = document.createElement('td'); contact.dataset.label = 'Liên hệ';
      const contactBox = document.createElement('div');
      contactBox.append(text('span', '', customer.email), text('small', '', customer.phone || 'Chưa có số điện thoại'));
      contact.append(contactBox);
      const orderCount = text('td', '', customer.orderCount); orderCount.dataset.label = 'Đơn hàng';
      const spend = text('td', '', money(customer.completedSpend)); spend.dataset.label = 'Đơn hoàn tất';
      const account = document.createElement('td'); account.dataset.label = 'Tài khoản';
      const accountStatus = text('span', 'customers-account-status' + (customer.accountStatus === 'locked' ? ' is-locked' : ''), customer.accountStatus === 'locked' ? 'Đã khóa' : 'Đang hoạt động');
      account.append(accountStatus);
      row.append(nameCell, contact, orderCount, spend, account); rows.append(row);
    }
  }
  function renderDetail(customer) {
    state.selectedId = customer.id;
    detail.replaceChildren();
    detail.append(text('h2', '', customer.fullName), text('p', '', 'Hồ sơ thành viên từ hệ thống.'));
    const grid = document.createElement('dl'); grid.className = 'customer-detail-grid';
    for (const [label, value] of [
      ['Mã thành viên', customer.id], ['Email', customer.email], ['Điện thoại', customer.phone || 'Chưa cung cấp'],
      ['Trạng thái tài khoản', customer.accountStatus === 'locked' ? 'Đã khóa' : 'Đang hoạt động'],
      ['Xác minh email', customer.emailVerifiedAt ? 'Đã xác minh' : 'Chưa xác minh'], ['Ngày tham gia', date(customer.createdAt)],
      ['Tổng đơn hàng', customer.orderCount], ['Đơn hoàn tất', customer.completedOrderCount],
      ['Chi tiêu đơn hoàn tất', money(customer.completedSpend)], ['Cuộc hội thoại hỗ trợ', customer.supportConversationCount],
    ]) {
      const box = document.createElement('div'); box.append(text('dt', '', label), text('dd', '', value)); grid.append(box);
    }
    detail.append(grid, text('h3', '', 'Đơn hàng gần đây'));
    const orderList = document.createElement('div'); orderList.className = 'customer-orders';
    for (const order of customer.orders || []) {
      const card = document.createElement('article'); card.className = 'customer-order';
      card.append(text('strong', '', `${order.orderNumber} · ${money(order.totalAmount)}`),
        text('span', '', `${order.status} · ${order.paymentMethod} · ${new Date(order.placedAt).toLocaleString('vi-VN')}`));
      orderList.append(card);
    }
    if (!customer.orders?.length) orderList.append(text('p', 'customer-detail-empty', 'Chưa có đơn hàng.'));
    detail.append(orderList);
    renderRows();
  }
  async function load({ keepSelection = true } = {}) {
    refresh.disabled = true;
    announce('Đang tải danh sách thành viên từ Backend…');
    try {
      const params = new URLSearchParams({ q: state.q, page: String(state.page), limit: String(state.limit) });
      const data = await request('admin/customers?' + params);
      state.customers = data.customers || [];
      state.totalItems = Number(data.meta?.totalItems || 0);
      state.totalPages = Number(data.meta?.totalPages || 0);
      byId('customers-total').textContent = new Intl.NumberFormat('vi-VN').format(state.totalItems);
      byId('customers-page-status').textContent = `Trang ${state.page} / ${Math.max(1, state.totalPages)}`;
      previous.disabled = state.page <= 1;
      next.disabled = state.page >= state.totalPages;
      renderRows();
      const selected = keepSelection && state.customers.find((customer) => customer.id === state.selectedId);
      if (selected) await openCustomer(selected.id);
      else if (state.customers.length) await openCustomer(state.customers[0].id);
      else { state.selectedId = ''; detail.replaceChildren(text('h2', '', 'Chưa có thành viên')); detail.append(text('p', '', 'Thành viên sẽ xuất hiện tại đây sau khi đăng ký.')); }
      announce(`Đã tải ${state.customers.length} / ${state.totalItems} thành viên từ MySQL.`);
    } catch (error) {
      state.customers = []; renderRows();
      announce(error.message || 'Không thể tải khách hàng. Hãy kiểm tra Backend và MySQL.', true);
    } finally { refresh.disabled = false; }
  }
  async function openCustomer(userId) {
    try {
      const data = await request('admin/customers/' + encodeURIComponent(userId));
      renderDetail(data.customer);
    } catch (error) { announce(error.message, true); }
  }

  rows.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-customer-id]');
    const customer = state.customers.find((item) => item.id === button?.dataset.customerId);
    if (customer) openCustomer(customer.id);
  });
  searchForm.addEventListener('submit', (event) => { event.preventDefault(); state.q = queryInput.value.trim(); state.page = 1; load({ keepSelection: false }); });
  previous.addEventListener('click', () => { if (state.page > 1) { state.page -= 1; load({ keepSelection: false }); } });
  next.addEventListener('click', () => { if (state.page < state.totalPages) { state.page += 1; load({ keepSelection: false }); } });
  refresh.addEventListener('click', () => load());
  window.GDAdminAuth.ready.then((user) => { if (user) load(); });
})();
