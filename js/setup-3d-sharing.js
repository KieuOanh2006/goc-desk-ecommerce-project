(() => {
  'use strict';
  if (['share', 'share-preview'].some(key => new URLSearchParams(location.search).has(key))) return;
  const dialog = document.getElementById('studio-share-dialog');
  if (!dialog || !globalThis.GocDeskApi) return;
  const form = document.getElementById('studio-share-form');
  const status = document.getElementById('studio-share-status');
  const feedback = document.getElementById('studio-share-form-status');
  const opener = document.getElementById('studio-share-open');
  const list = document.getElementById('studio-my-shares');
  let source, image, imageUrl, busy = false;
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
  async function captureSnapshot(snapshot) {
    // Render the canonical snapshot in an isolated, read-only scene. The editor
    // may still hold older catalog dimensions when an Admin has just changed them.
    const frame = document.createElement('iframe');
    frame.title = 'Tạo ảnh xem trước setup'; frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-1600px;top:0;width:1280px;height:1000px;border:0;pointer-events:none';
    try {
      const loaded = new Promise((resolve, reject) => {
        frame.onload = resolve; frame.onerror = () => reject(new Error('Không mở được cảnh tạo ảnh xem trước.'));
      });
      frame.src = 'setup-3d.html?share-preview=1'; document.body.append(frame);
      await Promise.race([loaded, new Promise((_, reject) => setTimeout(() => reject(new Error('Tải cảnh xem trước quá lâu. Hãy thử lại.')), 20000))]);
      frame.contentWindow.postMessage({ type: 'gocdesk-setup-preview', snapshot }, location.origin);
      const deadline = Date.now() + 20000;
      while (!frame.contentWindow.GocDeskStudioScene?.isReady()) {
        if (Date.now() > deadline) throw new Error('Không tạo được ảnh 3D. Kiểm tra thư viện đồ họa và thử lại.');
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      return await frame.contentWindow.GocDeskStudioScene.capture();
    } finally { frame.remove(); }
  }
  async function request(path, options) {
    const response = await GocDeskApi.request(path, options);
    const payload = await GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác chia sẻ.');
    return payload.data;
  }
  async function myShares() {
    const { shares } = await request('users/me/setup-shares?limit=20');
    list.replaceChildren();
    if (!shares.length) { list.textContent = 'Bạn chưa chia sẻ setup nào.'; return; }
    for (const share of shares) {
      const card = document.createElement('article'); card.className = 'studio-my-share';
      const name = document.createElement('strong'); name.textContent = share.title;
      const state = document.createElement('p'); state.textContent = { published: 'Đang công khai', hidden: 'Admin đã ẩn', withdrawn: 'Bạn đã gỡ' }[share.status] || share.status;
      const reason = document.createElement('p'); reason.textContent = share.moderationReason ? 'Lý do: ' + share.moderationReason : '';
      card.append(name, state, reason);
      if (share.status === 'published') {
        const link = document.createElement('a'); link.href = 'setup-3d.html?share=' + encodeURIComponent(share.publicId); link.textContent = 'Xem bài ↗';
        const withdraw = document.createElement('button'); withdraw.type = 'button'; withdraw.className = 'studio-button'; withdraw.textContent = 'Gỡ chia sẻ';
        withdraw.addEventListener('click', async () => {
          if (!confirm('Gỡ bài khỏi cộng đồng? Thiết kế riêng vẫn được giữ.')) return;
          withdraw.disabled = true;
          try { await request('users/me/setup-shares/' + encodeURIComponent(share.id) + '/withdraw', { method: 'POST' }); await myShares(); status.textContent = 'Đã gỡ bài chia sẻ.'; }
          catch (error) { status.textContent = error.message; withdraw.disabled = false; }
        });
        card.append(link, document.createTextNode(' '), withdraw);
      }
      list.append(card);
    }
  }
  document.getElementById('studio-shares-refresh').addEventListener('click', async event => {
    event.target.disabled = true;
    try { await myShares(); } catch (error) { list.textContent = error.message; }
    finally { event.target.disabled = false; }
  });
  opener.addEventListener('click', async () => {
    if (busy) return;
    busy = true; opener.disabled = true; status.textContent = 'Đang chuẩn bị ảnh và khung cảnh…';
    try {
      const user = await globalThis.GocDeskMemberCart.getMember(true);
      if (user?.role !== 'member') throw new Error('Đăng nhập tài khoản Member để lưu và chia sẻ thiết kế.');
      const setupId = document.getElementById('studio-saved-setups').value;
      if (!setupId) throw new Error('Hãy lưu thiết kế và chọn bộ đã lưu trước khi chia sẻ.');
      globalThis.GocDeskStudioShareBusy = true;
      const current = globalThis.GocDeskStudioScene.getState();
      source = (await request('studio/setups/' + encodeURIComponent(setupId) + '/share-source?sceneId=' + encodeURIComponent(current.sceneId))).source;
      if (JSON.stringify(stable(current.workspace.scenes[current.sceneId])) !== JSON.stringify(stable(source.snapshot.scene))) {
        throw new Error('Khung cảnh khác bản đã lưu. Bấm “Cập nhật bộ đã chọn” rồi chia sẻ lại.');
      }
      image = await captureSnapshot(source.snapshot);
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      imageUrl = URL.createObjectURL(image); document.getElementById('studio-share-preview').src = imageUrl;
      form.reset(); form.elements.title.value = document.getElementById('studio-setup-name').value.trim() || 'Góc setup của tôi';
      document.getElementById('studio-share-author').textContent = 'Tên tác giả công khai: ' + (user.fullName || user.full_name || 'Thành viên Góc Desk');
      feedback.textContent = ''; status.textContent = ''; dialog.showModal();
    } catch (error) { status.textContent = error.message; globalThis.GocDeskStudioShareBusy = false; }
    finally { busy = false; opener.disabled = false; }
  });
  function close() {
    if (busy) return;
    dialog.close(); globalThis.GocDeskStudioShareBusy = false;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null; image = null; source = null; opener.focus();
  }
  document.getElementById('studio-share-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (busy || !form.reportValidity() || !source || !image) return;
    busy = true; const button = form.querySelector('[type=submit]'); button.disabled = true;
    feedback.textContent = 'Đang đăng setup…';
    try {
      const data = new FormData();
      for (const [key, value] of Object.entries({ setupId: source.setupId, sceneId: source.sceneId, fingerprint: source.fingerprint,
        title: form.elements.title.value.trim(), description: form.elements.description.value.trim(), acceptedRules: 'true' })) data.append(key, value);
      data.append('image', image, 'setup.webp');
      const { share } = await request('setup-shares', { method: 'POST', body: data });
      busy = false; close();
      const link = document.createElement('a'); link.href = 'setup-3d.html?share=' + encodeURIComponent(share.publicId); link.textContent = 'Mở bài chia sẻ ↗';
      status.replaceChildren(document.createTextNode('Đã đăng setup lên cộng đồng. '), link);
      await myShares();
    } catch (error) { feedback.textContent = error.message; }
    finally { busy = false; button.disabled = false; }
  });
})();
