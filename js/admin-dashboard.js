(() => {
  const form = document.getElementById('dashboard-range');
  const fromInput = document.getElementById('dashboard-from');
  const toInput = document.getElementById('dashboard-to');
  const status = document.getElementById('dashboard-status');
  const kpis = document.getElementById('dashboard-kpis');
  const dailyRoot = document.getElementById('dashboard-daily');
  const bestSellers = document.getElementById('dashboard-best-sellers');
  const activeOrders = document.getElementById('dashboard-active-orders');
  const refresh = document.getElementById('dashboard-refresh');
  const exportButton = document.getElementById('dashboard-export');
  let currentDashboard = null;
  if (!form || !status || !window.GocDeskApi || !window.GDAdminAuth) return;

  const pad = (value) => String(value).padStart(2, '0');
  const orderStatuses = {
    pending_confirmation: 'Chờ xác nhận', confirmed: 'Đã xác nhận', preparing: 'Đang chuẩn bị',
    shipped: 'Đang giao', completed: 'Hoàn tất', cancelled: 'Đã hủy',
  };
  function localDate(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
  function money(value) { return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Number(value) || 0) + ' ₫'; }
  function number(value) { return new Intl.NumberFormat('vi-VN').format(Number(value) || 0); }
  function cell(row, text, tag = 'td') { const item = document.createElement(tag); item.textContent = text ?? '—'; row.append(item); return item; }
  function today() { const date = new Date(); date.setHours(0, 0, 0, 0); return date; }
  const end = today();
  const start = new Date(end); start.setDate(start.getDate() - 29);
  fromInput.value = localDate(start); toInput.value = localDate(end);

  function renderKpis(metrics) {
    const values = [
      ['Doanh thu hoàn tất', money(metrics.completedRevenue)],
      ['Đơn đã tạo trong kỳ', number(metrics.orders)],
      ['Đơn hoàn tất', number(metrics.completedOrders)],
      ['Đơn đang xử lý', number(metrics.activeOrders)],
      ['Khách hàng đang hoạt động', number(metrics.activeCustomers)],
      ['Khách mới trong kỳ', number(metrics.newCustomers)],
    ];
    kpis.replaceChildren();
    for (const [label, value] of values) {
      const card = document.createElement('article'); card.className = 'dashboard-live-kpi';
      const title = document.createElement('span'); title.textContent = label;
      const metric = document.createElement('strong'); metric.textContent = value;
      card.append(title, metric); kpis.append(card);
    }
  }
  function renderDaily(rows) {
    dailyRoot.replaceChildren();
    if (!rows.length) { const empty = document.createElement('p'); empty.textContent = 'Chưa có đơn hàng trong khoảng ngày này.'; dailyRoot.append(empty); return; }
    const max = Math.max(0, ...rows.map((row) => Number(row.completedRevenue) || 0));
    for (const row of rows) {
      const line = document.createElement('div'); line.className = 'dashboard-daily-row';
      const date = document.createElement('span'); date.textContent = new Date(row.date).toLocaleDateString('vi-VN');
      const track = document.createElement('span'); track.className = 'dashboard-daily-track';
      const bar = document.createElement('span'); bar.style.width = max ? Math.max(1, (Number(row.completedRevenue) || 0) / max * 100) + '%' : '0%'; track.append(bar);
      const amount = document.createElement('strong'); amount.textContent = money(row.completedRevenue);
      line.append(date, track, amount); dailyRoot.append(line);
    }
  }
  function renderTables(data) {
    bestSellers.replaceChildren(); activeOrders.replaceChildren();
    if (!data.bestSellers?.length) { const row = bestSellers.insertRow(); const item = cell(row, 'Chưa có đơn hoàn tất trong khoảng ngày này.'); item.colSpan = 3; }
    for (const product of data.bestSellers || []) {
      const row = bestSellers.insertRow(); cell(row, product.productName); cell(row, number(product.unitsSold)); cell(row, money(product.grossItemSales));
    }
    if (!data.activeOrderList?.length) { const row = activeOrders.insertRow(); const item = cell(row, 'Không có đơn cần xử lý.'); item.colSpan = 5; }
    for (const order of data.activeOrderList || []) {
      const row = activeOrders.insertRow(); cell(row, order.orderNumber); cell(row, order.customerName);
      cell(row, orderStatuses[order.status] || order.status);
      cell(row, money(order.totalAmount)); cell(row, new Date(order.placedAt).toLocaleString('vi-VN'));
    }
  }
  function csvCell(value) {
    let text = String(value ?? '');
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = "'" + text;
    return `"${text.replaceAll('"', '""')}"`;
  }
  function exportCsv() {
    if (!currentDashboard) return;
    const rows = [['Nhóm', 'Chỉ số', 'Giá trị']];
    for (const [label, value] of [
      ['Doanh thu hoàn tất', currentDashboard.metrics.completedRevenue],
      ['Đơn đã tạo trong kỳ', currentDashboard.metrics.orders],
      ['Đơn hoàn tất', currentDashboard.metrics.completedOrders],
      ['Đơn đang xử lý', currentDashboard.metrics.activeOrders],
      ['Khách hàng đang hoạt động', currentDashboard.metrics.activeCustomers],
      ['Khách mới trong kỳ', currentDashboard.metrics.newCustomers],
    ]) rows.push(['Tổng quan', label, value]);
    for (const item of currentDashboard.daily || []) rows.push(['Doanh thu theo ngày', item.date, item.completedRevenue]);
    for (const item of currentDashboard.bestSellers || []) rows.push(['Sản phẩm trong đơn hoàn tất', item.productName, `${item.unitsSold} sản phẩm · ${item.grossItemSales} VND`]);
    for (const item of currentDashboard.activeOrderList || []) rows.push(['Đơn cần xử lý', item.orderNumber, `${orderStatuses[item.status] || item.status} · ${item.totalAmount} VND`]);
    const content = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `goc-desk-dashboard-${fromInput.value}-${toInput.value}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function applyPreset(days) {
    const endDate = today();
    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - days + 1);
    fromInput.value = localDate(startDate);
    toInput.value = localDate(endDate);
    load();
  }
  async function load() {
    refresh.disabled = true;
    if (exportButton) exportButton.disabled = true;
    currentDashboard = null;
    status.textContent = 'Đang tải số liệu từ cửa hàng…'; status.classList.remove('is-error');
    try {
      await window.GDAdminAuth.ready;
      const query = new URLSearchParams({ from: fromInput.value, to: toInput.value });
      const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint('admin/dashboard?' + query), { cache: 'no-store' });
      const payload = await window.GocDeskApi.json(response);
      if (!response.ok) throw new Error(payload.message || 'Không thể tải dashboard.');
      const data = payload.data?.dashboard;
      if (!data?.metrics) throw new Error('Backend chưa trả về số liệu dashboard hợp lệ.');
      currentDashboard = data;
      if (exportButton) exportButton.disabled = false;
      renderKpis(data.metrics); renderDaily(data.daily || []); renderTables(data);
      status.textContent = `Số liệu từ ${new Date(data.from + 'T00:00:00').toLocaleDateString('vi-VN')} đến ${new Date(data.to + 'T00:00:00').toLocaleDateString('vi-VN')}.`;
    } catch (error) {
      status.textContent = error.message || 'Không thể tải số liệu. Kiểm tra kết nối rồi thử lại.';
      status.classList.add('is-error');
      currentDashboard = null;
      kpis.replaceChildren(); dailyRoot.replaceChildren(); bestSellers.replaceChildren(); activeOrders.replaceChildren();
    } finally { refresh.disabled = false; }
  }
  form.addEventListener('submit', (event) => { event.preventDefault(); if (form.reportValidity()) load(); });
  refresh.addEventListener('click', load);
  exportButton?.addEventListener('click', exportCsv);
  document.querySelectorAll('[data-range-days]').forEach((button) => button.addEventListener('click', () => applyPreset(Number(button.dataset.rangeDays))));
  load();
})();
