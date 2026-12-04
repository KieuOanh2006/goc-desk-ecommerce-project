(() => {
  const status = document.getElementById('support-requests-status');
  const list = document.getElementById('support-requests-list');
  const filter = document.getElementById('support-requests-filter');
  const refresh = document.getElementById('support-requests-refresh');
  const more = document.getElementById('support-requests-more');
  const title = document.getElementById('support-requests-title');
  const body = document.getElementById('support-requests-body');
  const form = document.getElementById('support-requests-form');
  const responseField = document.getElementById('support-requests-response');
  const statusField = document.getElementById('support-requests-status-select');
  const saveStatus = document.getElementById('support-requests-save-status');
  const assign = document.getElementById('support-requests-assign');
  if (!status || !list || !window.GocDeskApi || !window.GDAdminAuth) return;

  const labels = { open: 'Mới', in_progress: 'Đang xử lý', resolved: 'Đã giải quyết', closed: 'Đã đóng' };
  let requests = [];
  let activeRequest = null;
  let page = 1;
  let hasMore = false;
  let currentUser = null;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }
  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined) element.textContent = value;
    return element;
  }
  async function request(path, options) {
    const result = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint(path), options);
    const payload = await window.GocDeskApi.json(result);
    if (!result.ok) throw new Error(payload.message || 'Không thể cập nhật yêu cầu.');
    return payload.data || {};
  }
  function renderList() {
    list.replaceChildren();
    for (const item of requests) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'support-request-choice' + (item.id === activeRequest?.id ? ' is-active' : '');
      button.dataset.requestId = item.id;
      button.append(node('strong', '', item.subject), node('span', '', `${item.contactName} · ${item.contactEmail}`),
        node('small', '', `${labels[item.status] || item.status} · ${item.referenceCode || 'Chưa có mã'} · ${new Date(item.createdAt).toLocaleString('vi-VN')}`));
      list.append(button);
    }
    if (!requests.length) list.append(node('p', '', 'Chưa có yêu cầu hỗ trợ.'));
  }
  function renderDetail(item) {
    activeRequest = item;
    title.textContent = item.subject;
    body.replaceChildren();
    const metadata = document.createElement('dl');
    metadata.className = 'support-requests-meta';
    for (const [label, value] of [
      ['Người gửi', item.contactName], ['Email', item.contactEmail], ['Điện thoại', item.contactPhone || 'Không cung cấp'],
      ['Mã yêu cầu', item.referenceCode || '—'], ['Serial / mã đơn hàng', item.productReference || 'Không cung cấp'], ['Loại yêu cầu', item.category],
      ['Nhân viên xử lý', item.assigneeName || 'Chưa giao'], ['Ngày gửi', new Date(item.createdAt).toLocaleString('vi-VN')],
      ['Đã phản hồi', item.respondedAt ? new Date(item.respondedAt).toLocaleString('vi-VN') : 'Chưa phản hồi'],
    ]) {
      const entry = document.createElement('div');
      const term = node('dt', '', label); const description = node('dd', '', value);
      entry.append(term, description); metadata.append(entry);
    }
    const messageLabel = node('h3', '', 'Nội dung yêu cầu');
    const message = node('p', 'support-requests-message', item.message);
    body.append(metadata, messageLabel, message);
    form.hidden = false;
    responseField.value = item.adminResponse || '';
    statusField.value = item.status;
    assign.disabled = !currentUser || item.assignedToUserId === String(currentUser.id);
    assign.textContent = assign.disabled ? 'Đã nhận xử lý' : 'Nhận xử lý';
    renderList();
  }
  async function load({ reset = true } = {}) {
    refresh.disabled = true;
    try {
      currentUser ||= await window.GDAdminAuth.ready;
      if (reset) page = 1; else page += 1;
      const query = new URLSearchParams({ page: String(page), limit: '50' });
      if (filter.value) query.set('status', filter.value);
      const data = await request('admin/support-requests?' + query, { cache: 'no-store' });
      requests = reset ? data.requests || [] : requests.concat(data.requests || []);
      hasMore = page < Number(data.meta?.totalPages || 0);
      more.hidden = !hasMore;
      renderList();
      const selected = requests.find((item) => item.id === activeRequest?.id);
      if (selected) renderDetail(selected);
      else if (reset) { activeRequest = null; form.hidden = true; title.textContent = 'Chọn một yêu cầu'; body.replaceChildren(node('p', '', requests.length ? 'Chọn yêu cầu để xem thông tin liên hệ và nội dung.' : 'Chưa có yêu cầu hỗ trợ.')); }
      setStatus(`Đã tải ${requests.length} yêu cầu${hasMore ? ' · còn trang tiếp theo' : ''}.`);
    } catch (error) { setStatus(error.message || 'Không thể tải yêu cầu hỗ trợ.', true); }
    finally { refresh.disabled = false; }
  }

  list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-request-id]');
    const item = requests.find((candidate) => candidate.id === button?.dataset.requestId);
    if (item) renderDetail(item);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeRequest) return;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    saveStatus.textContent = '';
    try {
      const data = await request('admin/support-requests/' + encodeURIComponent(activeRequest.id), {
        method: 'PATCH',
        body: JSON.stringify({ status: statusField.value, adminResponse: responseField.value.trim() || null }),
      });
      const updated = { ...activeRequest, ...data.request };
      requests = requests.map((item) => item.id === updated.id ? { ...item, ...updated } : item);
      renderDetail(requests.find((item) => item.id === updated.id));
      saveStatus.textContent = 'Đã lưu cập nhật.';
      saveStatus.classList.add('is-success');
      saveStatus.classList.remove('is-error');
    } catch (error) {
      saveStatus.textContent = error.message || 'Không thể lưu cập nhật.';
      saveStatus.classList.add('is-error');
      saveStatus.classList.remove('is-success');
    } finally { button.disabled = false; }
  });
  assign.addEventListener('click', async () => {
    if (!activeRequest || !currentUser) return;
    assign.disabled = true;
    try {
      await request('admin/support-requests/' + encodeURIComponent(activeRequest.id), {
        method: 'PATCH', body: JSON.stringify({ assignedToUserId: String(currentUser.id) }),
      });
      await load();
      saveStatus.textContent = 'Đã nhận xử lý yêu cầu.';
      saveStatus.classList.add('is-success');
      saveStatus.classList.remove('is-error');
    } catch (error) {
      saveStatus.textContent = error.message || 'Không thể nhận xử lý yêu cầu.';
      saveStatus.classList.add('is-error');
      assign.disabled = false;
    }
  });
  refresh.addEventListener('click', () => load());
  more.addEventListener('click', () => { if (hasMore) load({ reset: false }); });
  filter.addEventListener('change', () => load());
  load();
})();
