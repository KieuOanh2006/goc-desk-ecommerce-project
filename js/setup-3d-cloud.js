(() => {
  if (['share', 'share-preview'].some(key => new URLSearchParams(globalThis.location.search).has(key))) return;
  const api = globalThis.GocDeskApi;
  const memberCart = globalThis.GocDeskMemberCart;
  const key = 'goc-desk:studio-layout:cap-nhat:v2';
  const status = document.getElementById('studio-cloud-status');
  const nameInput = document.getElementById('studio-setup-name');
  const saveButton = document.getElementById('studio-save-cloud');
  const select = document.getElementById('studio-saved-setups');
  const loadButton = document.getElementById('studio-load-cloud');
  const updateButton = document.getElementById('studio-update-cloud');
  const deleteButton = document.getElementById('studio-delete-cloud');
  const loginLink = document.getElementById('studio-login-link');
  if (!status || !api || !memberCart) return;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  async function request(path, options) {
    const response = await api.request(path, options);
    const payload = await api.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể tải bộ setup.');
    return payload.data || {};
  }

  function setMemberControls(enabled) {
    saveButton.disabled = !enabled;
    select.disabled = !enabled;
    updateButton.disabled = true;
    deleteButton.disabled = true;
    loadButton.disabled = true;
    loginLink.hidden = enabled;
  }

  function updateSelectedControls() {
    const selected = Boolean(select.value);
    loadButton.disabled = !selected;
    updateButton.disabled = !selected;
    deleteButton.disabled = !selected;
  }

  async function loadList() {
    const data = await request('studio/setups', { cache: 'no-store' });
    const setups = data.setups || [];
    const previous = select.value;
    select.replaceChildren(new Option('Chọn bộ setup', ''));
    for (const setup of setups) {
      select.add(new Option(setup.name + ' · ' + setup.roomName, setup.id));
    }
    if (setups.some((setup) => setup.id === previous)) select.value = previous;
    updateSelectedControls();
    return setups;
  }

  async function loadFromId(id, { reload = false } = {}) {
    const data = await request('studio/setups/' + encodeURIComponent(id), { cache: 'no-store' });
    if (!data.setup?.workspace) throw new Error('Bộ setup chưa có dữ liệu bố cục hợp lệ.');
    localStorage.setItem(key, JSON.stringify(data.setup.workspace));
    if (reload) globalThis.location.reload();
    else {
      setStatus('Đã tải bộ setup “' + data.setup.name + '” vào Studio.');
      nameInput.value = data.setup.name;
    }
  }

  const ready = (async () => {
    try {
      const user = await memberCart.getMember(true);
      const member = user?.role === 'member';
      setMemberControls(member);
      if (!member) {
        setStatus('Khách lưu bố cục trên thiết bị. Đăng nhập để lưu và mở bộ setup từ tài khoản.');
        const query = new URLSearchParams(globalThis.location.search);
        if (query.has('loadSetupId')) loginLink.href = 'account.html?next=studio&loadSetupId=' + encodeURIComponent(query.get('loadSetupId'));
        return;
      }

      const query = new URLSearchParams(globalThis.location.search);
      const loadSetupId = query.get('loadSetupId');
      if (loadSetupId && /^[1-9][0-9]{0,19}$/.test(loadSetupId)) {
        try {
          await loadFromId(loadSetupId);
          query.delete('loadSetupId');
          const queryText = query.toString();
          globalThis.history.replaceState(null, '', globalThis.location.pathname + (queryText ? '?' + queryText : '') + globalThis.location.hash);
        } catch (error) { setStatus(error.message || 'Không thể mở bộ setup đã lưu.', true); }
      }
      const setups = await loadList();
      if (loadSetupId && setups.some((setup) => setup.id === loadSetupId)) select.value = loadSetupId;
      updateSelectedControls();
      setStatus(setups.length ? `Tài khoản có ${setups.length} bộ setup đã lưu.` : 'Chưa có bộ setup trong tài khoản.');
    } catch (error) {
      setMemberControls(false);
      setStatus(error.message || 'Không thể kết nối tài khoản để đồng bộ bộ setup.', true);
    }
  })();

  saveButton.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); setStatus('Nhập tên bộ setup trước khi lưu.', true); return; }
    saveButton.disabled = true;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) throw new Error('Chưa có bố cục được lưu trên thiết bị.');
      const workspace = JSON.parse(raw);
      const data = await request('studio/setups', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, workspace }),
      });
      const setups = await loadList();
      select.value = data.setup.id;
      updateSelectedControls();
      setStatus('Đã lưu bộ setup vào tài khoản.');
    } catch (error) { setStatus(error.message || 'Không thể lưu bộ setup.', true); }
    finally { saveButton.disabled = false; }
  });

  loadButton.addEventListener('click', async () => {
    if (!select.value) { setStatus('Chọn bộ setup cần mở.', true); return; }
    loadButton.disabled = true;
    try { await loadFromId(select.value, { reload: true }); }
    catch (error) { setStatus(error.message || 'Không thể mở bộ setup.', true); loadButton.disabled = false; }
  });

  select.addEventListener('change', updateSelectedControls);

  updateButton.addEventListener('click', async () => {
    if (!select.value) { setStatus('Chọn bộ setup cần cập nhật.', true); return; }
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); setStatus('Nhập tên bộ setup trước khi cập nhật.', true); return; }
    updateButton.disabled = true;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) throw new Error('Chưa có bố cục được lưu trên thiết bị.');
      const data = await request('studio/setups/' + encodeURIComponent(select.value), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, workspace: JSON.parse(raw) }),
      });
      await loadList();
      select.value = data.setup.id;
      updateSelectedControls();
      setStatus('Đã cập nhật bộ setup đã chọn trong tài khoản.');
    } catch (error) { setStatus(error.message || 'Không thể cập nhật bộ setup.', true); updateSelectedControls(); }
  });

  deleteButton.addEventListener('click', async () => {
    if (!select.value) { setStatus('Chọn bộ setup cần xóa.', true); return; }
    const selectedId = select.value;
    if (!globalThis.confirm('Xóa bộ setup đã chọn khỏi tài khoản?')) return;
    deleteButton.disabled = true;
    try {
      await request('studio/setups/' + encodeURIComponent(selectedId), { method: 'DELETE' });
      await loadList();
      nameInput.value = '';
      updateSelectedControls();
      setStatus('Đã xóa bộ setup khỏi tài khoản. Bố cục đang mở trên thiết bị vẫn được giữ.');
    } catch (error) { setStatus(error.message || 'Không thể xóa bộ setup.', true); updateSelectedControls(); }
  });

  globalThis.GocDeskStudioCloud = Object.freeze({ ready, loadList });
})();
