(() => {
  const status = document.getElementById('review-status');
  const list = document.getElementById('review-list');
  const filter = document.getElementById('review-state');
  const refresh = document.getElementById('review-refresh');
  const more = document.getElementById('review-load-more');
  if (!status || !window.GDAdminAuth || !window.GocDeskApi) return;
  let cursor = null;
  let generation = 0;
  const pending = new Set();
  const node = (tag, text, className) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; };
  async function request(path, options) {
    const response = await window.GocDeskApi.request(path, options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload.data || {};
  }
  function card(share) {
    const article = node('article', undefined, 'setup-admin-card');
    const image = node('img'); image.loading = 'lazy'; image.alt = share.title; image.width = 480; image.height = 300;
    image.src = window.GocDeskApi.url(`admin/setup-shares/${encodeURIComponent(share.id)}/preview`);
    image.addEventListener('error', () => { image.hidden = true; });
    const body = node('div', undefined, 'setup-admin-body');
    const labels = { published: 'Đang công khai', hidden: 'Admin đã ẩn', withdrawn: 'Chủ bài đã gỡ' };
    body.append(node('h2', share.title), node('p', 'Tác giả: ' + share.authorName), node('p', share.description || ''), node('p', labels[share.status] || share.status));
    const created = new Date(share.createdAt);
    body.append(node('p', 'Đăng: ' + (Number.isNaN(created.getTime()) ? 'Chưa rõ' : created.toLocaleString('vi-VN'))));
    const count = Number(share.ratingCount) || 0;
    body.append(node('p', count ? `★ ${Number(share.averageRating).toFixed(1)} / 5 · ${count} lượt` : 'Chưa có đánh giá'));
    if (share.moderationReason || share.reason) body.append(node('p', 'Lý do xử lý: ' + (share.moderationReason || share.reason)));
    if (share.moderatedAt) body.append(node('p', 'Xử lý: ' + new Date(share.moderatedAt).toLocaleString('vi-VN') + (share.moderatedBy ? ' · Admin #' + share.moderatedBy : '')));
    if (share.status === 'published') { const view = node('a', 'Xem bài công khai ↗'); view.href = 'setup-3d.html?share=' + encodeURIComponent(share.publicId); body.append(view); }
    if (share.status !== 'withdrawn') {
      const form = node('form'); const feedback = node('p'); feedback.setAttribute('role', 'status');
      const label = node('label', share.status === 'published' ? 'Lý do ẩn bài (bắt buộc, tối đa 500 ký tự)' : 'Xác nhận khôi phục bài này lên Home');
      const input = share.status === 'published' ? node('textarea') : node('input');
      if (share.status === 'published') { input.maxLength = 500; input.required = true; input.rows = 3; } else { input.type = 'checkbox'; input.required = true; }
      label.append(input);
      const submit = node('button', share.status === 'published' ? 'Ẩn bài' : 'Khôi phục bài'); submit.type = 'submit'; submit.disabled = pending.has(String(share.id));
      form.append(label, submit, feedback); body.append(form);
      form.addEventListener('submit', async event => {
        event.preventDefault(); if (pending.has(String(share.id))) return;
        const reason = share.status === 'published' ? input.value.trim() : undefined;
        if (share.status === 'published' && (!reason || reason.length > 500)) { feedback.textContent = 'Vui lòng nhập lý do từ 1 đến 500 ký tự.'; input.focus(); return; }
        pending.add(String(share.id)); submit.disabled = true; feedback.textContent = 'Đang xử lý…';
        try { await request(`admin/setup-shares/${encodeURIComponent(share.id)}/moderation`, { method: 'PATCH', body: JSON.stringify({ action: share.status === 'published' ? 'hide' : 'restore', reason }) }); pending.delete(String(share.id)); await load(false); }
        catch (error) { feedback.textContent = error.message; }
        finally { pending.delete(String(share.id)); submit.disabled = false; }
      });
    }
    article.append(image, body); return article;
  }
  async function load(append = false) {
    const current = ++generation; const before = append ? cursor : null;
    refresh.disabled = true; more.disabled = true; status.textContent = 'Đang tải bài chia sẻ…';
    try {
      const user = await window.GDAdminAuth.ready;
      if (!user || !window.GDAdminAuth.canManage('setup-shares')) return;
      const params = new URLSearchParams({ status: filter.value, limit: '12' }); if (before) params.set('cursor', before);
      const data = await request('admin/setup-shares?' + params, { cache: 'no-store' });
      if (current !== generation) return;
      if (!Array.isArray(data.shares)) throw new Error('Dữ liệu chưa hợp lệ.');
      if (!append) list.replaceChildren();
      for (const share of data.shares) list.append(card(share));
      cursor = data.nextCursor || null; more.hidden = !cursor;
      status.textContent = list.childElementCount ? `Đã tải ${list.childElementCount} bài.` : 'Không có bài ở trạng thái này.';
    } catch (error) { if (current === generation) status.textContent = error.message + ' Chọn Tải lại để thử lại.'; }
    finally { if (current === generation) { refresh.disabled = false; more.disabled = false; } }
  }
  refresh.addEventListener('click', () => load()); filter.addEventListener('change', () => load()); more.addEventListener('click', () => load(true));
  load();
})();
