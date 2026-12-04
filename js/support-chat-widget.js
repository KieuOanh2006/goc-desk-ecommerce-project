(() => {
  'use strict';

  const api = window.GocDeskApi;
  if (!api || document.getElementById('support-chat-widget')) return;

  const root = document.createElement('aside');
  root.id = 'support-chat-widget';
  root.className = 'support-widget';
  root.setAttribute('aria-label', 'Trò chuyện với nhân viên hỗ trợ');
  const launcher = document.createElement('button');
  launcher.className = 'support-widget-launcher'; launcher.type = 'button';
  launcher.setAttribute('aria-expanded', 'false'); launcher.setAttribute('aria-controls', 'support-widget-panel');
  launcher.textContent = 'Chat với nhân viên';
  const panel = document.createElement('section');
  panel.id = 'support-widget-panel'; panel.className = 'support-widget-panel'; panel.hidden = true;
  const heading = document.createElement('header'); heading.className = 'support-widget-heading';
  const headingCopy = document.createElement('div');
  const title = document.createElement('strong'); title.textContent = 'Góc Desk hỗ trợ';
  const subtitle = document.createElement('small'); subtitle.textContent = 'Nhắn trực tiếp với nhân viên';
  headingCopy.append(title, subtitle);
  const close = document.createElement('button'); close.type = 'button'; close.className = 'support-widget-close'; close.textContent = 'Đóng';
  heading.append(headingCopy, close);
  const status = document.createElement('p'); status.className = 'support-widget-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const messages = document.createElement('div'); messages.className = 'support-widget-messages'; messages.setAttribute('aria-label', 'Tin nhắn');
  const form = document.createElement('form'); form.className = 'support-widget-form';
  const identityFields = document.createElement('div'); identityFields.className = 'support-widget-identity';
  const nameLabel = document.createElement('label'); nameLabel.textContent = 'Tên của bạn';
  const nameInput = document.createElement('input'); nameInput.name = 'displayName'; nameInput.maxLength = 80; nameInput.required = true; nameInput.autocomplete = 'name';
  nameLabel.append(nameInput);
  const subjectLabel = document.createElement('label'); subjectLabel.textContent = 'Bạn cần hỗ trợ về';
  const subjectInput = document.createElement('input'); subjectInput.name = 'subject'; subjectInput.maxLength = 160; subjectInput.required = true; subjectInput.value = 'Tư vấn sản phẩm';
  subjectLabel.append(subjectInput);
  identityFields.append(nameLabel, subjectLabel);
  const bodyLabel = document.createElement('label'); bodyLabel.className = 'support-widget-body-label'; bodyLabel.textContent = 'Tin nhắn';
  const bodyInput = document.createElement('textarea'); bodyInput.name = 'body'; bodyInput.rows = 3; bodyInput.maxLength = 3000; bodyInput.required = true; bodyInput.placeholder = 'Nhập nội dung cần hỗ trợ…';
  bodyLabel.append(bodyInput);
  const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'support-widget-submit'; submit.textContent = 'Gửi tin nhắn';
  form.append(identityFields, bodyLabel, submit);
  const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'support-widget-reset'; reset.textContent = 'Bắt đầu hội thoại mới'; reset.hidden = true;
  panel.append(heading, status, messages, form, reset);
  root.append(launcher, panel); document.body.append(root);

  const storageKeys = { id: 'gocdesk:guest-support-id', token: 'gocdesk:guest-support-token' };
  const guestSessionMemory = new Map();
  let user = null;
  let conversation = null;
  let guestSessionCleared = false;
  let messagesTimer = null;
  let heartbeatTimer = null;
  let pendingBody = '';
  let pendingKey = '';

  function requestKey() {
    return window.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const value = Math.random() * 16 | 0; return (c === 'x' ? value : (value & 3 | 8)).toString(16);
    });
  }
  function setStatus(message, error = false) { status.textContent = message; status.classList.toggle('is-error', error); }
  async function request(path, options = {}) {
    const response = await api.request(path, options);
    const payload = await api.json(response);
    if (!response.ok) {
      const error = new Error(payload.message || 'Không thể gửi yêu cầu.');
      error.status = response.status;
      error.code = payload.error?.code;
      throw error;
    }
    return payload.data || {};
  }
  function sessionStorageGet(key) {
    if (guestSessionCleared) return null;
    try {
      const value = sessionStorage.getItem(key);
      if (value) { guestSessionMemory.set(key, value); return value; }
    } catch { /* Keep the current tab working if storage is unavailable. */ }
    return guestSessionMemory.get(key) || null;
  }
  function sessionStorageSet(key, value) {
    guestSessionCleared = false;
    guestSessionMemory.set(key, value);
    try { sessionStorage.setItem(key, value); } catch { /* Keep the current tab working if storage is unavailable. */ }
  }
  function clearGuestSession() {
    guestSessionCleared = true;
    guestSessionMemory.clear();
    try { sessionStorage.removeItem(storageKeys.id); sessionStorage.removeItem(storageKeys.token); } catch { /* Ignore unavailable tab storage. */ }
    conversation = null;
  }
  function guestHeaders() {
    return { 'X-Chat-Token': sessionStorageGet(storageKeys.token) || '' };
  }
  function stopMessagePolling() {
    if (messagesTimer) window.clearInterval(messagesTimer);
    messagesTimer = null;
  }
  function stopPolling() {
    stopMessagePolling();
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  function renderMessages(items) {
    const stickToBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 48;
    messages.replaceChildren();
    for (const item of items || []) {
      const bubble = document.createElement('article');
      bubble.className = 'support-widget-message' + (item.senderRole === 'staff' || item.senderRole === 'order_support_staff' || item.senderRole === 'admin' ? ' is-staff' : '');
      const author = document.createElement('strong'); author.textContent = item.senderName || (item.senderRole === 'member' || item.senderRole === 'guest' ? 'Bạn' : 'Nhân viên');
      const body = document.createElement('p'); body.textContent = item.body;
      bubble.append(author, body); messages.append(bubble);
    }
    if (stickToBottom) messages.scrollTop = messages.scrollHeight;
  }
  function showComposer({ isGuest = false, newConversation = false } = {}) {
    identityFields.hidden = !isGuest;
    form.elements.displayName.required = isGuest && newConversation;
    subjectLabel.hidden = !newConversation;
    form.elements.subject.required = newConversation;
    form.elements.body.placeholder = newConversation ? 'Nhập tin nhắn đầu tiên…' : 'Nhập tin nhắn…';
    form.hidden = false;
    reset.hidden = true;
  }
  async function loadMemberThread() {
    const data = await request('support/conversations?status=open&limit=1', { cache: 'no-store' });
    conversation = data.conversations?.[0] || null;
    if (!conversation) {
      messages.replaceChildren(); messages.hidden = true;
      showComposer({ newConversation: true }); setStatus('Nhân viên sẽ tiếp nhận tin nhắn của bạn.');
      return;
    }
    identityFields.hidden = true;
    form.elements.displayName.required = false;
    subjectLabel.hidden = true;
    form.elements.subject.required = false;
    const thread = await request(`support/conversations/${encodeURIComponent(conversation.id)}/messages?limit=100`, { cache: 'no-store' });
    messages.hidden = false; renderMessages(thread.messages);
    form.hidden = conversation.status !== 'open'; reset.hidden = conversation.status === 'open';
    setStatus(conversation.status === 'open' ? 'Đang kết nối với nhân viên hỗ trợ.' : 'Hội thoại đã đóng.');
  }
  async function loadGuestThread() {
    const id = sessionStorageGet(storageKeys.id);
    const token = sessionStorageGet(storageKeys.token);
    if (!id || !token) { clearGuestSession(); messages.replaceChildren(); messages.hidden = true; showComposer({ isGuest: true, newConversation: true }); setStatus('Bạn có thể nhắn tin mà không cần tạo tài khoản.'); return; }
    try {
      const data = await request(`support/live/sessions/${encodeURIComponent(id)}`, { headers: guestHeaders(), cache: 'no-store' });
      conversation = data.conversation; messages.hidden = false; renderMessages(data.messages);
      form.hidden = conversation.status !== 'open'; reset.hidden = conversation.status === 'open'; identityFields.hidden = true; subjectLabel.hidden = true;
      form.elements.displayName.required = false;
      form.elements.subject.required = false;
      setStatus(conversation.status === 'open' ? 'Cuộc trò chuyện chỉ tồn tại tạm thời trên tab này.' : 'Cuộc hội thoại đã đóng.');
    } catch (error) {
      if (error.status === 404 || error.status === 410 || error.code === 'GUEST_CHAT_NOT_FOUND') {
        clearGuestSession(); messages.replaceChildren(); messages.hidden = true;
        showComposer({ isGuest: true, newConversation: true });
        setStatus('Phiên trò chuyện đã hết hạn. Hãy gửi tin nhắn mới để bắt đầu lại.');
        return;
      }
      form.hidden = true; reset.hidden = true;
      setStatus(`${error.message || 'Không tải được cuộc trò chuyện.'} Phiên vẫn được giữ; hãy thử tải lại sau.`, true);
    }
  }
  async function heartbeat() {
    const id = sessionStorageGet(storageKeys.id);
    if (!id || !sessionStorageGet(storageKeys.token) || document.hidden) return;
    try { await request(`support/live/sessions/${encodeURIComponent(id)}/heartbeat`, { method: 'POST', headers: guestHeaders() }); }
    catch { /* A later refresh will show when the temporary guest session expires. */ }
  }
  async function loadThread() {
    if (user?.role === 'member') await loadMemberThread();
    else if (!user) await loadGuestThread();
  }
  async function startPolling() {
    stopMessagePolling();
    await loadThread();
    messagesTimer = window.setInterval(() => {
      if (!document.hidden && !panel.hidden) loadThread().catch((error) => setStatus(error.message, true));
    }, 5000);
    if (!user) {
      if (!heartbeatTimer) heartbeatTimer = window.setInterval(heartbeat, 20_000);
      heartbeat();
    }
  }
  async function identifyUser() {
    try {
      const data = await request('auth/me', { cache: 'no-store' });
      user = data.user?.role === 'member' ? data.user : null;
      if (data.user && data.user.role !== 'member') setStatus('Đăng nhập tài khoản khách hàng để chat tại đây.');
    } catch { user = null; }
  }
  async function createGuestConversation(body) {
    const input = {
      displayName: form.elements.displayName.value.trim(),
      subject: form.elements.subject.value.trim(), body,
      idempotencyKey: pendingKey || requestKey(),
    };
    pendingKey = input.idempotencyKey;
    const data = await request('support/live/sessions', { method: 'POST', body: JSON.stringify(input) });
    conversation = data.session;
    sessionStorageSet(storageKeys.id, conversation.id); sessionStorageSet(storageKeys.token, data.token);
    pendingKey = ''; await loadGuestThread();
  }
  async function createMemberConversation(body) {
    const input = { subject: form.elements.subject.value.trim(), body, idempotencyKey: pendingKey || requestKey() };
    pendingKey = input.idempotencyKey;
    await request('support/conversations', { method: 'POST', body: JSON.stringify(input) });
    pendingKey = ''; await loadMemberThread();
  }
  async function sendMessage(body) {
    if (!conversation || conversation.status !== 'open') return;
    const key = pendingBody === body ? pendingKey : requestKey(); pendingBody = body; pendingKey = key;
    const base = user?.role === 'member' ? 'support' : 'support/live';
    const id = user?.role === 'member' ? conversation.id : sessionStorageGet(storageKeys.id);
    const headers = { 'Content-Type': 'application/json', ...(user?.role === 'member' ? {} : guestHeaders()) };
    await request(`${base}/${user?.role === 'member' ? 'conversations' : 'sessions'}/${encodeURIComponent(id)}/messages`, {
      method: 'POST', headers, body: JSON.stringify({ body, idempotencyKey: key }),
    });
    pendingBody = ''; pendingKey = ''; form.elements.body.value = ''; await loadThread();
  }

  launcher.addEventListener('click', async () => {
    panel.hidden = !panel.hidden; launcher.setAttribute('aria-expanded', String(!panel.hidden));
    if (panel.hidden) { stopMessagePolling(); return; }
    launcher.textContent = 'Đang kết nối…';
    try { await identifyUser(); await startPolling(); }
    catch (error) { setStatus(error.message || 'Không tải được cuộc hội thoại.', true); }
    finally { launcher.textContent = 'Chat với nhân viên'; }
  });
  close.addEventListener('click', () => { panel.hidden = true; launcher.setAttribute('aria-expanded', 'false'); stopMessagePolling(); launcher.focus(); });
  reset.addEventListener('click', () => {
    if (!user) clearGuestSession(); else conversation = null;
    messages.replaceChildren(); messages.hidden = true; form.elements.body.value = ''; showComposer({ isGuest: !user, newConversation: true });
    setStatus('Bắt đầu cuộc hội thoại mới.');
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const body = form.elements.body.value.trim(); if (!body) return;
    submit.disabled = true;
    try {
      if (!conversation) {
        if (user?.role === 'member') await createMemberConversation(body);
        else await createGuestConversation(body);
      } else await sendMessage(body);
      form.elements.body.value = '';
    } catch (error) { setStatus(error.message || 'Không gửi được tin nhắn. Bạn có thể thử lại.', true); }
    finally { submit.disabled = false; }
  });
  document.addEventListener('visibilitychange', heartbeat);
  window.addEventListener('pagehide', () => stopPolling(), { once: true });
})();
