(() => {
  const form = document.getElementById('dashboard-range');
  const fromInput = document.getElementById('dashboard-from');
  const toInput = document.getElementById('dashboard-to');
  const status = document.getElementById('dashboard-status');
  const kpis = document.getElementById('dashboard-kpis');
  const dailyRoot = document.getElementById('dashboard-daily');
  const bestSellers = document.getElementById('dashboard-best-sellers');
  const activeOrders = document.getElementById('dashboard-active-orders');
  const orderChart = document.getElementById('dashboard-order-chart');
  const customerChart = document.getElementById('dashboard-customer-chart');
  const trafficChart = document.getElementById('dashboard-traffic-chart');
  const conversionChart = document.getElementById('dashboard-conversion-chart');
  const warrantyChart = document.getElementById('dashboard-warranty-chart');
  const refresh = document.getElementById('dashboard-refresh');
  const exportButton = document.getElementById('dashboard-export');
  let currentDashboard = null;
  let loadVersion = 0;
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
  function element(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }
  function svgElement(tag, attributes = {}) {
    const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value);
    return item;
  }
  const count = (value) => Math.max(0, Number(value) || 0);
  const shortDate = (value) => new Date(value + 'T00:00:00').toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  const dateKey = (value) => String(value).slice(0, 10);
  function dailySeries(rows, key, from, to) {
    const values = new Map(rows.map((row) => [dateKey(row.date), count(row[key])]));
    const points = [];
    const date = new Date(from + 'T00:00:00');
    const last = new Date(to + 'T00:00:00');
    for (; date <= last && points.length < 367; date.setDate(date.getDate() + 1)) {
      const key = localDate(date);
      points.push({ date: key, value: values.get(key) || 0 });
    }
    return points;
  }
  function renderLineChart(root, rows, key, data, label, format = number) {
    root.replaceChildren();
    const points = dailySeries(rows, key, data.from, data.to);
    if (!points.length) { root.append(element('p', 'dashboard-chart-empty', 'Chưa có dữ liệu trong kỳ.')); return; }
    const total = points.reduce((sum, point) => sum + point.value, 0);
    root.append(element('strong', 'dashboard-chart-total', format(total)));
    if (!total) root.append(element('p', 'dashboard-chart-empty', 'Chưa ghi nhận ' + label.toLowerCase() + ' trong kỳ.'));
    const max = Math.max(1, ...points.map((point) => point.value));
    const chart = element('div', 'dashboard-line-chart');
    const axis = element('div', 'dashboard-chart-y');
    const compact = (value) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
    for (const fraction of [1, 0.5, 0]) axis.append(element('span', '', compact(max * fraction)));
    const svg = svgElement('svg', { viewBox: '0 0 600 180', preserveAspectRatio: 'none', role: 'img', 'aria-label': label + ' theo ngày: ' + format(total) });
    for (const y of [8, 90, 172]) svg.append(svgElement('line', { x1: 0, y1: y, x2: 600, y2: y, class: 'dashboard-chart-gridline' }));
    const coords = points.map((point, index) => ({ ...point, x: points.length === 1 ? 300 : 8 + index / (points.length - 1) * 584, y: 172 - point.value / max * 164 }));
    const path = coords.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ');
    svg.append(svgElement('path', { d: `${path} L${coords.at(-1).x},172 L${coords[0].x},172 Z`, class: 'dashboard-chart-area' }));
    svg.append(svgElement('path', { d: path, class: 'dashboard-chart-line' }));
    for (const point of coords) {
      const dot = svgElement('circle', { cx: point.x, cy: point.y, r: points.length > 90 ? 1.8 : 3.5, class: 'dashboard-chart-point' + (point.value === 0 && points.length > 1 ? ' is-zero' : '') });
      const title = svgElement('title'); title.textContent = `${shortDate(point.date)}: ${format(point.value)}`; dot.append(title); svg.append(dot);
    }
    chart.append(axis, svg); root.append(chart);
    const dates = element('div', 'dashboard-chart-x');
    const indices = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
    for (const index of indices) dates.append(element('span', '', shortDate(points[index].date)));
    root.append(dates);
    const details = element('details', 'dashboard-chart-details');
    details.append(element('summary', '', 'Xem số liệu từng ngày'));
    const wrap = element('div', 'dashboard-table-wrap');
    const table = element('table');
    const head = table.createTHead().insertRow(); cell(head, 'Ngày', 'th'); cell(head, label, 'th');
    const body = table.createTBody();
    for (const point of points) { const row = body.insertRow(); cell(row, point.date.split('-').reverse().join('/')); cell(row, format(point.value)); }
    wrap.append(table); details.append(wrap); root.append(details);
  }
  function renderDonut(root, items, center, caption, emptyText) {
    root.replaceChildren();
    const total = items.reduce((sum, item) => sum + count(item.value), 0);
    const layout = element('div', 'dashboard-donut-layout');
    const ring = element('div', 'dashboard-donut');
    const svg = svgElement('svg', { viewBox: '0 0 160 160', role: 'img', 'aria-label': items.map((item) => `${item.label}: ${number(item.value)}`).join(', ') });
    svg.append(svgElement('circle', { cx: 80, cy: 80, r: 62, class: 'dashboard-donut-track' }));
    const circumference = 2 * Math.PI * 62;
    const visibleSegments = items.filter((item) => count(item.value) > 0).length;
    let offset = 0;
    for (const item of items) {
      const length = total ? count(item.value) / total * circumference : 0;
      if (!length) continue;
      const gap = visibleSegments > 1 ? Math.min(4, length * 0.15) : 0;
      const arc = svgElement('circle', { cx: 80, cy: 80, r: 62, fill: 'none', stroke: item.color, 'stroke-width': 20, 'stroke-dasharray': `${length - gap} ${circumference - length + gap}`, 'stroke-dashoffset': -(offset + gap / 2), transform: 'rotate(-90 80 80)' });
      const title = svgElement('title'); title.textContent = `${item.label}: ${number(item.value)}`; arc.append(title); svg.append(arc); offset += length;
    }
    const text = element('div', 'dashboard-donut-center'); text.append(element('strong', '', center), element('span', '', caption));
    ring.append(svg, text);
    const legend = element('ul', 'dashboard-chart-legend');
    for (const item of items) {
      const row = element('li'); const dot = element('i'); dot.style.backgroundColor = item.color; dot.setAttribute('aria-hidden', 'true');
      const values = element('div', 'dashboard-legend-values');
      values.append(element('strong', '', number(item.value)), element('span', '', total ? new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 }).format(count(item.value) / total) : '—'));
      row.append(dot, element('span', '', item.label), values); legend.append(row);
    }
    layout.append(ring, legend); root.append(layout);
    if (!total) root.append(element('p', 'dashboard-chart-empty', emptyText));
  }
  function renderBars(root, items, emptyText) {
    root.replaceChildren();
    const max = Math.max(1, ...items.map((item) => count(item.value)));
    for (const item of items) {
      const row = element('div', 'dashboard-bar-row');
      const label = element('div', 'dashboard-bar-label'); label.append(element('span', '', item.label), element('strong', '', number(item.value)));
      const track = element('div', 'dashboard-bar-track'); track.setAttribute('aria-hidden', 'true');
      const bar = element('span'); bar.style.width = count(item.value) / max * 100 + '%'; bar.style.backgroundColor = item.color;
      track.append(bar); row.append(label, track); root.append(row);
    }
    if (!items.some((item) => count(item.value))) root.append(element('p', 'dashboard-chart-empty', emptyText));
  }
  function renderCharts(data) {
    const metrics = data.metrics;
    const otherOrders = Math.max(0, count(metrics.orders) - count(metrics.completedOrders) - count(metrics.activeOrders));
    renderDonut(orderChart, [
      { label: 'Hoàn tất', value: metrics.completedOrders, color: '#3657b2' },
      { label: 'Đang xử lý', value: metrics.activeOrders, color: '#df7458' },
      ...(otherOrders ? [{ label: 'Trạng thái khác', value: otherOrders, color: '#8d77cc' }] : []),
    ], number(metrics.orders), 'đơn trong kỳ', 'Chưa có đơn được tạo trong kỳ.');
    renderBars(customerChart, [
      { label: 'Tài khoản đang hoạt động', value: metrics.activeCustomers, color: '#3657b2' },
      { label: 'Khách mới trong kỳ', value: metrics.newCustomers, color: '#df7458' },
    ], 'Chưa có khách hàng đang hoạt động.');
    renderLineChart(dailyRoot, data.daily || [], 'completedRevenue', data, 'Doanh thu hoàn tất', money);
    const traffic = data.reports?.traffic;
    if (traffic) {
      renderLineChart(trafficChart, traffic.daily || [], 'views', data, 'Lượt xem sản phẩm');
      const viewers = count(traffic.viewers);
      const converted = Math.min(viewers, count(traffic.convertedCustomers));
      const rate = viewers ? new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 }).format(converted / viewers) : '—';
      renderDonut(conversionChart, [
        { label: 'Đã đặt hàng', value: converted, color: '#3657b2' },
        { label: 'Chưa đặt hàng', value: viewers - converted, color: '#dce4f5' },
      ], rate, 'chuyển đổi', 'Chưa có thành viên xem sản phẩm để tính tỷ lệ.');
    } else {
      for (const root of [trafficChart, conversionChart]) root.replaceChildren(element('p', 'dashboard-chart-empty', 'Chưa có dữ liệu lượt xem và chuyển đổi.'));
    }
    if (Array.isArray(data.reports?.warranty)) {
      const statuses = { open: 'Mới tiếp nhận', in_progress: 'Đang xử lý', resolved: 'Đã giải quyết', closed: 'Đã đóng' };
      const values = new Map(data.reports.warranty.map((item) => [item.status, count(item.count)]));
      const items = Object.entries(statuses).map(([key, label], index) => ({ label, value: values.get(key) || 0, color: ['#3657b2', '#df7458', '#238b7c', '#8d77cc'][index] }));
      for (const [key, value] of values) if (!statuses[key]) items.push({ label: 'Trạng thái khác', value, color: '#8a96aa' });
      renderBars(warrantyChart, items, 'Chưa có yêu cầu bảo hành được tạo trong kỳ.');
    } else warrantyChart.replaceChildren(element('p', 'dashboard-chart-empty', 'Chưa có dữ liệu bảo hành.'));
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
    for (const item of currentDashboard.reports?.traffic?.daily || []) rows.push(['Lượt xem sản phẩm', item.date, item.views]);
    const traffic = currentDashboard.reports?.traffic;
    if (traffic) {
      rows.push(['Chuyển đổi', 'Thành viên đã xem', traffic.viewers], ['Chuyển đổi', 'Thành viên đã đặt hàng sau khi xem', traffic.convertedCustomers]);
    }
    for (const item of currentDashboard.reports?.warranty || []) rows.push(['Bảo hành', item.status, item.count]);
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
    const version = ++loadVersion;
    refresh.disabled = true;
    if (exportButton) exportButton.disabled = true;
    currentDashboard = null;
    for (const root of [kpis, dailyRoot, bestSellers, activeOrders, orderChart, customerChart, trafficChart, conversionChart, warrantyChart]) root.replaceChildren();
    status.textContent = 'Đang tải số liệu từ cửa hàng…'; status.classList.remove('is-error');
    try {
      await window.GDAdminAuth.ready;
      const query = new URLSearchParams({ from: fromInput.value, to: toInput.value });
      const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint('admin/dashboard?' + query), { cache: 'no-store' });
      const payload = await window.GocDeskApi.json(response);
      if (version !== loadVersion) return;
      if (!response.ok) throw new Error(payload.message || 'Không thể tải dashboard.');
      const data = payload.data?.dashboard;
      if (!data?.metrics) throw new Error('Backend chưa trả về số liệu dashboard hợp lệ.');
      currentDashboard = data;
      if (exportButton) exportButton.disabled = false;
      renderKpis(data.metrics); renderCharts(data); renderTables(data);
      status.textContent = `Số liệu từ ${new Date(data.from + 'T00:00:00').toLocaleDateString('vi-VN')} đến ${new Date(data.to + 'T00:00:00').toLocaleDateString('vi-VN')}.`;
    } catch (error) {
      if (version !== loadVersion) return;
      status.textContent = error.message || 'Không thể tải số liệu. Kiểm tra kết nối rồi thử lại.';
      status.classList.add('is-error');
      currentDashboard = null;
      for (const root of [kpis, dailyRoot, bestSellers, activeOrders, orderChart, customerChart, trafficChart, conversionChart, warrantyChart]) root.replaceChildren();
    } finally { if (version === loadVersion) refresh.disabled = false; }
  }
  form.addEventListener('submit', (event) => { event.preventDefault(); if (form.reportValidity()) load(); });
  refresh.addEventListener('click', load);
  exportButton?.addEventListener('click', exportCsv);
  document.querySelectorAll('[data-range-days]').forEach((button) => button.addEventListener('click', () => applyPreset(Number(button.dataset.rangeDays))));
  load();
})();
