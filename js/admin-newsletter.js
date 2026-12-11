(() => {
  const byId = (id) => document.getElementById(id);
  const status = byId('newsletter-status');
  const campaignForm = byId('newsletter-campaign-form');
  const campaignList = byId('newsletter-campaign-list');
  const subscriberList = byId('newsletter-subscriber-list');
  const countsNode = byId('newsletter-counts');
  const refresh = byId('newsletter-refresh');
  const subscriberFilter = byId('newsletter-subscriber-filter');
  if (!status || !campaignForm || !window.GocDeskApi || !window.GDAdminAuth) return;

  const stateLabels = {
    draft: 'Bản nháp', sending: 'Đang gửi', sent: 'Đã gửi', attention_required: 'Cần kiểm tra',
    pending: 'Chờ xác nhận', subscribed: 'Đã xác nhận', unsubscribed: 'Đã hủy', unverified: 'Chưa xác nhận',
  };
  const countLabels = [
    ['subscribed', 'Đã xác nhận'], ['pending', 'Chờ xác nhận'],
    ['unsubscribed', 'Đã hủy'], ['unverified', 'Dữ liệu cũ'],
  ];

  function announce(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  async function request(path, options) {
    const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint(path), options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload.data || {};
  }
  function moneyDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? String(value) : date.toLocaleString('vi-VN');
  }
  function renderCounts(counts = {}) {
    countsNode.replaceChildren();
    for (const [key, label] of countLabels) {
      const card = element('div', 'newsletter-count');
      card.append(element('strong', '', String(counts[key] || 0)), element('span', '', label));
      countsNode.append(card);
    }
  }
  function actionButton(label, action, id, disabled = false) {
    const button = element('button', '', label);
    button.type = 'button';
    button.dataset.action = action;
    button.dataset.id = id;
    button.disabled = disabled;
    return button;
  }
  function renderCampaigns(items = []) {
    campaignList.replaceChildren();
    if (!items.length) {
      campaignList.append(element('p', 'newsletter-empty', 'Chưa có bản tin. Hãy tạo bản nháp ở biểu mẫu bên trái.'));
      return;
    }
    for (const item of items) {
      const card = element('article', 'newsletter-item');
      const details = element('div');
      details.append(element('h3', '', item.subject));
      details.append(element('p', '', `${stateLabels[item.status] || item.status} · ${item.recipientCount || 0} người nhận · ${item.sentCount || 0} gửi thành công · ${item.uncertainCount || 0} chưa rõ kết quả`));
      details.append(element('p', '', `Tạo lúc ${moneyDate(item.createdAt)}${item.sentAt ? ` · Kết thúc ${moneyDate(item.sentAt)}` : ''}`));
      const actions = element('div', 'newsletter-item-actions');
      const isDraft = item.status === 'draft';
      actions.append(actionButton('Sửa', 'edit', item.id, !isDraft));
      actions.append(actionButton('Gửi thử', 'test', item.id, !isDraft));
      actions.append(actionButton('Gửi bản tin', 'send', item.id, !isDraft));
      card.append(details, actions);
      campaignList.append(card);
    }
  }
  function renderSubscribers(items = [], meta = {}) {
    subscriberList.replaceChildren();
    if (!items.length) {
      subscriberList.append(element('p', 'newsletter-empty', 'Không tìm thấy đăng ký phù hợp.'));
      return;
    }
    for (const item of items) {
      const card = element('article', 'newsletter-item');
      card.append(element('h3', '', item.email));
      card.append(element('p', '', `${stateLabels[item.status] || item.status} · Đồng ý ${moneyDate(item.consentAt)} · Xác nhận ${moneyDate(item.confirmedAt)}`));
      subscriberList.append(card);
    }
    if (meta.totalItems > items.length) subscriberList.append(element('p', 'newsletter-empty', `Đang hiển thị ${items.length} trong ${meta.totalItems} email. Dùng bộ lọc để tìm email cụ thể.`));
  }
  function campaignData() {
    return {
      subject: String(campaignForm.elements.subject.value || '').trim(),
      body: String(campaignForm.elements.body.value || '').trim(),
    };
  }
  async function load() {
    refresh.disabled = true;
    announce('Đang tải đăng ký và bản tin…');
    try {
      await window.GDAdminAuth.ready;
      const queryForm = new FormData(subscriberFilter);
      const query = new URLSearchParams();
      if (String(queryForm.get('q') || '').trim()) query.set('q', String(queryForm.get('q')).trim());
      if (queryForm.get('status')) query.set('status', String(queryForm.get('status')));
      const [summary, subscriptions, campaigns] = await Promise.all([
        request('admin/newsletter/summary', { cache: 'no-store' }),
        request(`admin/newsletter/subscriptions?${query}`, { cache: 'no-store' }),
        request('admin/newsletter/campaigns', { cache: 'no-store' }),
      ]);
      renderCounts(summary.counts);
      renderSubscribers(subscriptions.items, subscriptions.meta);
      renderCampaigns(campaigns.items);
      announce(`Đã tải ${summary.counts?.subscribed || 0} email đã xác nhận và ${(campaigns.items || []).length} bản tin.`);
    } catch (error) {
      renderCounts();
      campaignList.replaceChildren(element('p', 'newsletter-empty', 'Chưa thể tải bản tin. Kiểm tra Backend và MySQL rồi thử lại.'));
      subscriberList.replaceChildren(element('p', 'newsletter-empty', 'Chưa thể tải danh sách đăng ký.'));
      announce(error.message || 'Không thể tải dữ liệu bản tin.', true);
    } finally { refresh.disabled = false; }
  }
  async function saveCampaign(event) {
    event.preventDefault();
    const id = campaignForm.dataset.campaignId;
    const submit = campaignForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const data = await request(id ? `admin/newsletter/campaigns/${encodeURIComponent(id)}` : 'admin/newsletter/campaigns', {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify(campaignData()),
      });
      campaignForm.reset();
      delete campaignForm.dataset.campaignId;
      byId('newsletter-form-title').textContent = 'Soạn bản tin';
      submit.textContent = 'Lưu bản nháp';
      announce(id ? 'Đã cập nhật bản nháp.' : `Đã lưu bản nháp “${data.campaign?.subject || ''}”.`);
      await load();
    } catch (error) { announce(error.message, true); }
    finally { submit.disabled = false; }
  }
  async function editCampaign(id) {
    try {
      const { campaign } = await request(`admin/newsletter/campaigns/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (campaign.status !== 'draft') throw new Error('Chỉ có thể sửa bản nháp chưa gửi.');
      campaignForm.dataset.campaignId = campaign.id;
      campaignForm.elements.subject.value = campaign.subject;
      campaignForm.elements.body.value = campaign.body;
      byId('newsletter-form-title').textContent = 'Sửa bản nháp';
      campaignForm.querySelector('button[type="submit"]').textContent = 'Cập nhật bản nháp';
      campaignForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (error) { announce(error.message, true); }
  }
  async function testCampaign(id) {
    const email = String(byId('newsletter-test-email').value || '').trim();
    if (!email) { announce('Nhập email nhận thử trước khi gửi.', true); byId('newsletter-test-email').focus(); return; }
    try {
      await request(`admin/newsletter/campaigns/${encodeURIComponent(id)}/test`, {
        method: 'POST', body: JSON.stringify({ email }),
      });
      announce(`Đã gửi email xem trước đến ${email}.`);
    } catch (error) { announce(error.message, true); }
  }
  async function sendCampaign(id) {
    const recipients = Number(document.querySelector('.newsletter-count strong')?.textContent || 0);
    if (!recipients) { announce('Chưa có người nhận xác nhận đăng ký.', true); return; }
    if (!window.confirm(`Gửi bản tin một lần đến tối đa ${recipients} email đã xác nhận? Hãy gửi thử và kiểm tra nội dung trước. Kết quả gửi không chắc chắn sẽ không được gửi lại tự động.`)) return;
    announce('Đang gửi bản tin. Không tải lại trang trong lúc gửi…');
    try {
      const result = await request(`admin/newsletter/campaigns/${encodeURIComponent(id)}/send`, {
        method: 'POST', timeoutMs: 300000,
      });
      const campaign = result.campaign || {};
      announce(`Đã xử lý ${campaign.recipientCount || 0} email: ${campaign.sentCount || 0} gửi được, ${campaign.uncertainCount || 0} chưa rõ kết quả, ${campaign.skippedCount || 0} đã hủy trước khi gửi.`);
      await load();
    } catch (error) {
      announce(`${error.message || 'Không rõ kết quả gửi.'} Tải lại trạng thái trước khi thực hiện thêm thao tác.`, true);
      await load();
    }
  }

  campaignForm.addEventListener('submit', saveCampaign);
  campaignForm.addEventListener('reset', () => {
    delete campaignForm.dataset.campaignId;
    byId('newsletter-form-title').textContent = 'Soạn bản tin';
    const submit = campaignForm.querySelector('button[type="submit"]');
    if (submit) submit.textContent = 'Lưu bản nháp';
  });
  subscriberFilter.addEventListener('submit', (event) => { event.preventDefault(); load(); });
  refresh.addEventListener('click', load);
  campaignList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    if (button.dataset.action === 'edit') editCampaign(button.dataset.id);
    if (button.dataset.action === 'test') testCampaign(button.dataset.id);
    if (button.dataset.action === 'send') sendCampaign(button.dataset.id);
  });
  byId('admin-auth-status')?.querySelector('button')?.addEventListener('click', load);
  window.GDAdminAuth.ready.then((user) => { if (user) load(); });
})();
