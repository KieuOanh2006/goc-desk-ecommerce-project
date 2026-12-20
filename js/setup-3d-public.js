(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (params.has('share-preview')) {
    const ready = new Promise(resolve => {
      const receive = event => {
        if (parent === globalThis || event.source !== parent || event.origin !== location.origin
          || event.data?.type !== 'gocdesk-setup-preview') return;
        removeEventListener('message', receive);
        resolve(event.data.snapshot);
      };
      addEventListener('message', receive);
    });
    globalThis.GocDeskStudioPublic = Object.freeze({ enabled: true, preview: true, ready });
    document.body.classList.add('studio-public-view');
    return;
  }
  if (!params.has('share')) return;
  const publicId = params.get('share');
  let resolveScene, rejectScene;
  const ready = new Promise((resolve, reject) => { resolveScene = resolve; rejectScene = reject; });
  // The scene consumer awaits this promise; loading starts only after the user asks for 3D.
  ready.catch(() => {});
  globalThis.GocDeskStudioPublic = Object.freeze({ enabled: true, ready });
  document.body.classList.add('studio-public-view');
  const workspace = document.querySelector('.studio-workspace');
  workspace.hidden = true;
  const panel = document.createElement('section'); panel.className = 'public-setup-panel';
  panel.innerHTML = '<a href="index.html#community-setups">← Góc setup cộng đồng</a><h1 id="public-setup-title">Đang tải setup…</h1><p id="public-setup-author"></p><img id="public-setup-image" alt="Ảnh setup được chia sẻ" hidden><p id="public-setup-description"></p><p>Thiết kế chỉ xem · Bạn có thể xoay góc nhìn và thu phóng, không thay đổi bản gốc.</p><div class="studio-button-row"><button type="button" id="public-setup-view" class="studio-button studio-button-primary" disabled>Xem 3D</button><button type="button" id="public-setup-copy" class="studio-button" disabled>Sao chép liên kết</button></div><section aria-labelledby="public-rating-title"><h2 id="public-rating-title">Bạn thấy setup này thế nào?</h2><p id="public-setup-score"></p><form id="public-rating-form" hidden><label for="public-rating-stars">Đánh giá của bạn</label><select id="public-rating-stars" required><option value="">Chọn số sao</option><option value="1">★ — 1 sao</option><option value="2">★★ — 2 sao</option><option value="3">★★★ — 3 sao</option><option value="4">★★★★ — 4 sao</option><option value="5">★★★★★ — 5 sao</option></select><button type="submit" class="studio-button studio-button-primary">Gửi đánh giá</button></form><a id="public-rating-login" hidden>Đăng nhập để chấm sao ↗</a></section><p id="public-setup-status" role="status" aria-live="polite"></p>';
  document.querySelector('main').prepend(panel);
  const byId = id => document.getElementById(id);
  const status = byId('public-setup-status');
  const view = byId('public-setup-view');
  const form = byId('public-rating-form');
  async function request(path, options) {
    const response = await GocDeskApi.request(path, options);
    const payload = await GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Bài không còn công khai hoặc chưa thể kết nối.');
    return payload.data;
  }
  function score(value) { byId('public-setup-score').textContent = Number(value.ratingCount) ? `★ ${Number(value.averageRating).toFixed(1)} / 5 · ${value.ratingCount} lượt đánh giá` : 'Chưa có đánh giá.'; }
  let user;
  (async () => {
    try {
      if (!/^[a-f0-9-]{36}$/i.test(publicId || '')) throw new Error('Liên kết setup không hợp lệ.');
      const { share } = await request('setup-shares/' + encodeURIComponent(publicId));
      byId('public-setup-title').textContent = share.title;
      document.title = share.title + ' | Góc Desk';
      byId('public-setup-author').textContent = 'Chia sẻ bởi ' + share.authorName;
      byId('public-setup-description').textContent = share.description;
      const image = byId('public-setup-image'); image.src = GocDeskApi.url(share.previewUrl); image.hidden = false;
      image.addEventListener('error', () => { image.hidden = true; status.textContent = 'Ảnh không còn khả dụng. Bài có thể đã được gỡ hoặc ẩn.'; });
      score(share); view.disabled = false; byId('public-setup-copy').disabled = false;
      try { user = (await request('auth/me')).user; } catch (_) { user = null; }
      if (user?.role === 'member') {
        const { rating } = await request('users/me/setup-share-ratings/' + encodeURIComponent(publicId));
        if (rating) byId('public-rating-stars').value = String(rating);
        form.hidden = false;
      } else if (!user) {
        const login = byId('public-rating-login');
        login.href = 'account.html?next=setup-share&share=' + encodeURIComponent(publicId); login.hidden = false;
      } else status.textContent = 'Tài khoản nhân viên được xem; chấm sao dành cho Member.';
    } catch (error) {
      byId('public-setup-title').textContent = 'Không thể mở setup'; status.textContent = error.message; rejectScene(error);
    }
  })();
  view.addEventListener('click', async () => {
    view.disabled = true; status.textContent = 'Đang tải cảnh 3D…';
    try {
      const { snapshot } = await request('setup-shares/' + encodeURIComponent(publicId) + '/scene');
      workspace.hidden = false; resolveScene(snapshot); view.hidden = true;
      status.textContent = 'Kéo trong khung để đổi góc nhìn; cuộn để thu phóng.';
      workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) { status.textContent = error.message; view.disabled = false; }
  });
  byId('public-setup-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.origin + location.pathname + '?share=' + encodeURIComponent(publicId)); status.textContent = 'Đã sao chép liên kết.'; }
    catch (_) { status.textContent = 'Liên kết: ' + location.origin + location.pathname + '?share=' + encodeURIComponent(publicId); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const button = form.querySelector('button'); button.disabled = true;
    try {
      const data = await request('setup-shares/' + encodeURIComponent(publicId) + '/rating', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stars: Number(byId('public-rating-stars').value) }) });
      score(data); status.textContent = 'Đã lưu đánh giá của bạn. Bạn có thể thay đổi số sao.';
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  });
})();
