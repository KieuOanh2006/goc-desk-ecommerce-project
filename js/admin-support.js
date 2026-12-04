(() => {
  const status = document.getElementById('support-admin-status');
  const list = document.getElementById('support-admin-list');
  const thread = document.getElementById('support-admin-thread');
  const title = document.getElementById('support-admin-title');
  const memberInfo = document.getElementById('support-member-info');
  const actions = document.getElementById('support-admin-actions');
  const filter = document.getElementById('support-filter');
  const refresh = document.getElementById('support-refresh');
  const reply = document.getElementById('support-admin-reply');
  const toggle = document.getElementById('support-toggle-status');
  const assign = document.getElementById('support-assign-self');
  const loadMore = document.getElementById('support-load-more');
  const loadOlder = document.getElementById('support-load-older');
  const tabs = [...document.querySelectorAll('[data-support-tab]')];
  if (!status || !list || !thread || !window.GocDeskApi || !window.GDAdminAuth) return;
  let conversations = [];
  let activeId = null;
  let currentUser = null;
  let threadBeforeId = null;
  let listHasMore = false;
  let pendingReply = { body: '', key: '' };
  let activeKind = 'member';
  let requestRevision = 0;

  function isCurrent(revision, kind) {
    return revision === requestRevision && kind === activeKind;
  }

  function setStatus(message, isError = false) { status.textContent = message; status.classList.toggle('is-error', isError); }
  function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  function requestKey() { return window.crypto?.randomUUID ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  async function request(path, options) {
    const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint(path), options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload.data || {};
  }
  function renderList() {
    list.replaceChildren();
    if (!conversations.length) { list.append(el('p', '', 'Chưa có cuộc hội thoại.')); return; }
    for (const item of conversations) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'support-admin-choice' + (item.id === activeId ? ' is-active' : ''); button.dataset.id = item.id;
      if (activeKind === 'guest') {
        button.append(el('strong', '', item.subject), el('span', '', item.displayName + ' · Khách vãng lai'), el('span', '', item.lastMessage || ''),
          el('small', '', (item.status === 'open' ? 'Đang mở' : 'Đã đóng') + (item.unreadCount ? ` · ${item.unreadCount} tin mới` : '') + ' · Phiên tạm thời'));
      } else {
        button.append(el('strong', '', item.subject), el('span', '', item.memberName + ' · ' + item.memberEmail), el('span', '', item.lastMessage || ''),
          el('small', '', (item.status === 'open' ? 'Đang mở' : 'Đã đóng') + (item.unreadCount ? ` · ${item.unreadCount} tin mới` : '') + (item.assignedToUserId ? ` · Đã giao #${item.assignedToUserId}` : ' · Chưa giao')));
      }
      list.append(button);
    }
  }
  function renderMessages(messages, { older = false, stickToBottom = true } = {}) {
    const oldHeight = thread.scrollHeight;
    const oldTop = thread.scrollTop;
    const fragment = document.createDocumentFragment();
    for (const message of messages || []) {
      const isStaffMessage = activeKind === 'guest' ? message.senderRole === 'staff' : message.senderRole !== 'member';
      const card = el('article', 'support-admin-message' + (isStaffMessage ? ' is-staff' : ''));
      card.append(el('strong', '', (message.senderName || 'Nhân viên') + ' · ' + new Date(message.createdAt).toLocaleString('vi-VN')), el('p', '', message.body));
      fragment.append(card);
    }
    if (older) thread.prepend(fragment); else thread.replaceChildren(fragment);
    if (older) thread.scrollTop = oldTop + thread.scrollHeight - oldHeight;
    else if (stickToBottom) thread.scrollTop = thread.scrollHeight;
    else thread.scrollTop = oldTop;
  }
  async function loadThread(id, { older = false, polling = false, revision = requestRevision } = {}) {
    const nearBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 48;
    const params = new URLSearchParams({ limit: '50' });
    if (older && threadBeforeId) params.set('beforeId', threadBeforeId);
    const data = await request('admin/support/conversations/' + encodeURIComponent(id) + '/messages?' + params, { cache: 'no-store' });
    if (!isCurrent(revision, 'member')) return;
    activeId = id;
    const conversation = data.conversation;
    title.textContent = conversation.subject + (conversation.status === 'closed' ? ' · Đã đóng' : '');
    memberInfo.textContent = [conversation.memberName, conversation.memberEmail, conversation.orderId ? 'Đơn ' + conversation.orderId : ''].filter(Boolean).join(' · ');
    if (older) {
      renderMessages(data.messages, { older: true });
    } else {
      renderMessages(data.messages, { stickToBottom: !polling || nearBottom });
    }
    threadBeforeId = data.beforeId;
    loadOlder.hidden = !data.hasOlder;
    actions.hidden = false; reply.hidden = conversation.status !== 'open';
    assign.hidden = false;
    toggle.textContent = conversation.status === 'open' ? 'Đóng hội thoại' : 'Mở lại hội thoại';
    toggle.dataset.status = conversation.status === 'open' ? 'closed' : 'open';
    assign.textContent = conversation.assignedToUserId === String(currentUser?.id) ? 'Đã nhận xử lý' : 'Nhận xử lý';
    assign.disabled = !currentUser || conversation.assignedToUserId === String(currentUser.id);
    if (!older) renderList();
  }
  async function loadGuestThread(id, { polling = false, revision = requestRevision } = {}) {
    const data = await request('admin/support/live/sessions/' + encodeURIComponent(id), { cache: 'no-store' });
    if (!isCurrent(revision, 'guest')) return;
    activeId = id;
    const conversation = data.conversation;
    title.textContent = conversation.subject + (conversation.status === 'closed' ? ' · Đã đóng' : '');
    memberInfo.textContent = `${conversation.displayName} · Khách vãng lai · Phiên sẽ tự hết hạn khi khách rời website`;
    renderMessages(data.messages, { stickToBottom: true });
    threadBeforeId = null; loadOlder.hidden = true; loadMore.hidden = true;
    actions.hidden = false; reply.hidden = conversation.status !== 'open'; assign.hidden = true;
    toggle.textContent = conversation.status === 'open' ? 'Đóng hội thoại' : 'Mở lại hội thoại';
    toggle.dataset.status = conversation.status === 'open' ? 'closed' : 'open';
    if (!polling) renderList();
  }
  async function loadGuests(reset = true, { polling = false, revision = requestRevision } = {}) {
    if (refresh) refresh.disabled = true;
    try {
      currentUser ||= await window.GDAdminAuth.ready;
      if (!isCurrent(revision, 'guest')) return;
      const query = filter.value ? '?status=' + encodeURIComponent(filter.value) : '';
      const data = await request('admin/support/live/sessions' + query, { cache: 'no-store' });
      if (!isCurrent(revision, 'guest')) return;
      conversations = data.conversations || [];
      listHasMore = false;
      loadMore.hidden = true;
      renderList();
      if (activeId && conversations.some((item) => item.id === activeId)) {
        await loadGuestThread(activeId, { polling, revision });
      } else if (reset) {
        activeId = null;
        actions.hidden = true;
        title.textContent = '\u0043h\u1ECDn cu\u1ED9c h\u1ED9i tho\u1EA1i';
        thread.replaceChildren(el('p', '', conversations.length ? '\u0043h\u1ECDn m\u1ED9t cu\u1ED9c h\u1ED9i tho\u1EA1i \u0111\u1EC3 xem n\u1ED9i dung.' : '\u0043h\u01B0a c\u00F3 kh\u00E1ch v\u00E3ng lai c\u1EA7n h\u1ED7 tr\u1EE3.'));
      }
      if (!isCurrent(revision, 'guest')) return;
      setStatus(conversations.length ? '\u0110\u00E3 t\u1EA3i ' + conversations.length + ' h\u1ED9i tho\u1EA1i kh\u00E1ch v\u00E3ng lai.' : '\u0043h\u01B0a c\u00F3 h\u1ED9i tho\u1EA1i kh\u00E1ch v\u00E3ng lai.');
    } catch (error) {
      if (isCurrent(revision, 'guest')) setStatus(error.message || '\u004Bh\u00F4ng th\u1EC3 t\u1EA3i tin nh\u1EAFn kh\u00E1ch v\u00E3ng lai.', true);
    } finally {
      if (refresh && isCurrent(revision, 'guest')) refresh.disabled = false;
    }
  }
  async function load(reset = true, { polling = false } = {}) {
    const kind = activeKind;
    const revision = ++requestRevision;
    if (kind === 'guest') return loadGuests(reset, { polling, revision });
    if (refresh) refresh.disabled = true;
    try {
      currentUser ||= await window.GDAdminAuth.ready;
      if (!isCurrent(revision, 'member')) return;
      const params = new URLSearchParams({ limit: '50' });
      if (filter.value) params.set('status', filter.value);
      if (!reset && conversations.length) params.set('beforeId', conversations.at(-1).id);
      const data = await request('admin/support/conversations?' + params, { cache: 'no-store' });
      if (!isCurrent(revision, 'member')) return;
      const batch = data.conversations || [];
      conversations = reset ? batch : conversations.concat(batch);
      listHasMore = batch.length === 50;
      loadMore.hidden = !listHasMore;
      renderList();
      if (activeId && conversations.some((item) => item.id === activeId)) {
        await loadThread(activeId, { polling, revision });
      } else if (reset) {
        activeId = null;
        actions.hidden = true;
        title.textContent = '\u0043h\u1ECDn cu\u1ED9c h\u1ED9i tho\u1EA1i';
        thread.replaceChildren(el('p', '', conversations.length ? '\u0043h\u1ECDn m\u1ED9t cu\u1ED9c h\u1ED9i tho\u1EA1i \u0111\u1EC3 xem n\u1ED9i dung.' : '\u0043h\u01B0a c\u00F3 cu\u1ED9c h\u1ED9i tho\u1EA1i.'));
      }
      if (!isCurrent(revision, 'member')) return;
      const suffix = listHasMore ? ' \u00B7 c\u00F2n h\u1ED9i tho\u1EA1i \u0111\u1EC3 t\u1EA3i' : '';
      setStatus(conversations.length ? '\u0110\u00E3 t\u1EA3i ' + conversations.length + ' cu\u1ED9c h\u1ED9i tho\u1EA1i' + suffix + '.' : '\u0043h\u01B0a c\u00F3 cu\u1ED9c h\u1ED9i tho\u1EA1i.');
    } catch (error) {
      if (isCurrent(revision, 'member')) setStatus(error.message || '\u004Bh\u00F4ng th\u1EC3 t\u1EA3i tin nh\u1EAFn.', true);
    } finally {
      if (refresh && isCurrent(revision, 'member')) refresh.disabled = false;
    }
  }
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-id]');
    if (!button) return;
    const kind = activeKind;
    const revision = ++requestRevision;
    activeId = button.dataset.id;
    try {
      if (kind === 'guest') await loadGuestThread(button.dataset.id, { revision });
      else await loadThread(button.dataset.id, { revision });
    } catch (error) {
      if (isCurrent(revision, kind)) setStatus(error.message, true);
    }
  });
  reply.addEventListener('submit', async (event) => {
    event.preventDefault(); if (!activeId || !reply.reportValidity()) return;
    const button = reply.querySelector('button'); button.disabled = true;
    const body = reply.elements.body.value;
    if (pendingReply.body !== body) pendingReply = { body, key: requestKey() };
    try {
      const path = activeKind === 'guest' ? 'admin/support/live/sessions/' : 'admin/support/conversations/';
      await request(path + encodeURIComponent(activeId) + '/messages', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body, idempotencyKey: pendingReply.key }),
      });
      reply.reset(); pendingReply = { body: '', key: '' }; await load();
    } catch (error) { setStatus(error.message || 'Không thể gửi trả lời.', true); }
    finally { button.disabled = false; }
  });
  toggle.addEventListener('click', async () => {
    if (!activeId) return; toggle.disabled = true;
    try {
      const path = activeKind === 'guest' ? 'admin/support/live/sessions/' : 'admin/support/conversations/';
      await request(path + encodeURIComponent(activeId), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: toggle.dataset.status }) }); await load();
    }
    catch (error) { setStatus(error.message || 'Không thể đổi trạng thái hội thoại.', true); }
    finally { toggle.disabled = false; }
  });
  assign.addEventListener('click', async () => {
    if (!activeId || !currentUser) return; assign.disabled = true;
    try { await request('admin/support/conversations/' + encodeURIComponent(activeId), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ assignedToUserId: String(currentUser.id) }) }); await load(); }
    catch (error) { setStatus(error.message || 'Không thể nhận xử lý hội thoại.', true); assign.disabled = false; }
  });
  loadOlder.addEventListener('click', async () => {
    if (!activeId || activeKind !== 'member') return;
    const revision = ++requestRevision;
    loadOlder.disabled = true;
    try { await loadThread(activeId, { older: true, revision }); }
    catch (error) { if (isCurrent(revision, 'member')) setStatus(error.message, true); }
    finally { if (isCurrent(revision, 'member')) loadOlder.disabled = false; }
  });
  loadMore.addEventListener('click', () => { if (listHasMore) load(false); });
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    activeKind = tab.dataset.supportTab;
    tabs.forEach((item) => item.setAttribute('aria-selected', String(item === tab)));
    activeId = null; pendingReply = { body: '', key: '' }; actions.hidden = true;
    load(true);
  }));
  refresh.addEventListener('click', () => load()); filter.addEventListener('change', () => load()); load();
  window.setInterval(() => { if (!document.hidden && !refresh.disabled) load(true, { polling: true }); }, 5000);
})();
