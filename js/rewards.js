(() => {
  const tierGrid = document.querySelector('.member-tier-grid');
  const rewardGrid = document.querySelector('.reward-grid');
  const resultStatus = document.getElementById('reward-results-status');
  const filterButtons = [...document.querySelectorAll('#reward-filters [data-reward-filter]')];
  const dialog = document.getElementById('reward-dialog');
  const dialogTitle = document.getElementById('reward-dialog-title');
  const dialogCost = document.getElementById('reward-dialog-cost');
  const dialogNote = document.getElementById('reward-dialog-note');
  const dialogStatus = document.getElementById('reward-dialog-status');
  const redeemButton = document.getElementById('reward-save');
  const overview = document.getElementById('member-overview');
  const rulesNote = document.querySelector('.rewards-policy-note');
  if (!tierGrid || !rewardGrid || !window.GocDeskApi) return;

  let selectedReward = null;
  let member = null;
  let activeFilter = 'all';
  let rewards = [];

  const registerCta = document.querySelector('.rewards-register button');
  const loginCta = document.querySelector('.rewards-overview button.rewards-outline');
  registerCta?.removeAttribute('popovertarget');
  registerCta?.addEventListener('click', () => window.location.assign('account.html#register'));
  loginCta?.removeAttribute('popovertarget');
  loginCta?.addEventListener('click', () => window.location.assign('account.html#login'));

  function formatInteger(value) {
    const normalized = String(value ?? '').replace(/\.0+$/, '');
    if (!/^\d+$/.test(normalized)) return String(value ?? '');
    try {
      return BigInt(normalized).toLocaleString('vi-VN');
    } catch {
      return normalized;
    }
  }

  function request(path, options) {
    return window.GocDeskApi.request(path, options);
  }

  async function readData(path) {
    const response = await request(path, { cache: 'no-store' });
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không tải được dữ liệu.');
    return payload.data;
  }

  function makeEmpty(message, parent) {
    const empty = document.createElement('p');
    empty.className = 'reward-empty';
    empty.textContent = message;
    parent.append(empty);
  }

  function benefitList(value) {
    if (Array.isArray(value)) return value.map(String);
    if (typeof value === 'string' && value.trim()) return [value];
    if (value && typeof value === 'object') {
      return Object.entries(value).map(([key, item]) => key + ': ' + String(item));
    }
    return [];
  }

  function renderTiers(tiers) {
    tierGrid.replaceChildren();
    for (const [index, tier] of tiers.entries()) {
      const card = document.createElement('article');
      card.className = 'member-tier';
      const memberCard = document.createElement('div');
      memberCard.className = 'member-card';
      const name = document.createElement('strong');
      name.textContent = tier.name;
      const caption = document.createElement('span');
      caption.textContent = 'Góc Desk Member';
      const line = document.createElement('div');
      line.className = 'member-card-line';
      line.setAttribute('aria-hidden', 'true');
      const threshold = document.createElement('small');
      threshold.textContent = tier.qualifyingSpendThreshold == null
        ? 'Thông tin ngưỡng sẽ được cập nhật sau.'
        : 'Ngưỡng tích lũy: ' + formatInteger(tier.qualifyingSpendThreshold) + ' ₫';
      const brand = document.createElement('span');
      brand.className = 'member-card-brand';
      brand.textContent = 'góc desk.';
      memberCard.append(name, caption, line, threshold, brand);
      const heading = document.createElement('h3');
      heading.textContent = 'Hạng ' + tier.name;
      const list = document.createElement('ul');
      const benefits = benefitList(tier.benefits);
      if (benefits.length) {
        for (const benefit of benefits) {
          const item = document.createElement('li');
          item.textContent = benefit;
          list.append(item);
        }
      } else {
        const item = document.createElement('li');
        item.textContent = 'Quyền lợi sẽ được cập nhật sau.';
        list.append(item);
      }
      card.append(memberCard, heading, list);
      card.dataset.tierRank = String(index);
      tierGrid.append(card);
    }
    if (!tiers.length) makeEmpty('Thông tin hạng thành viên sẽ được cập nhật sau.', tierGrid);
    const copy = document.querySelector('#member-tiers .rewards-section-heading p:last-child');
    if (copy) copy.textContent = tiers.length ? tiers.length + ' hạng thành viên.' : 'Thông tin hạng thành viên sẽ được cập nhật sau.';
  }

  function renderRewards(items) {
    rewardGrid.replaceChildren();
    rewards = items;
    for (const reward of items) {
      const card = document.createElement('article');
      card.className = 'reward-card';
      card.dataset.rewardType = reward.type === 'voucher' ? 'voucher' : 'gift';
      const art = document.createElement('div');
      art.className = 'reward-art';
      art.setAttribute('aria-hidden', 'true');
      art.textContent = reward.type === 'voucher' ? 'Mã ưu đãi' : 'Quà';
      const title = document.createElement('h3');
      title.textContent = reward.name;
      const cost = document.createElement('p');
      cost.textContent = formatInteger(reward.pointsCost) + ' điểm';
      const description = document.createElement('small');
      description.textContent = reward.description || (reward.expiresAt
        ? 'Mã ưu đãi dùng đến ' + reward.expiresAt + '.'
        : 'Đổi điểm để nhận phần thưởng này.');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = reward.type === 'voucher' ? 'Đổi voucher' : 'Đổi quà';
      button.addEventListener('click', () => openReward(reward));
      card.append(art, title, cost, description, button);
      rewardGrid.append(card);
    }
    if (!items.length) makeEmpty('Hiện chưa có phần thưởng nào.', rewardGrid);
    applyFilter(activeFilter);
  }

  function applyFilter(filter) {
    activeFilter = ['all', 'gift', 'voucher'].includes(filter) ? filter : 'all';
    for (const button of filterButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.rewardFilter === activeFilter));
    }
    let visibleCount = 0;
    for (const card of rewardGrid.querySelectorAll('.reward-card')) {
      const visible = activeFilter === 'all' || card.dataset.rewardType === activeFilter;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    }
    if (resultStatus) {
      resultStatus.textContent = visibleCount + (visibleCount === 1 ? ' phần thưởng' : ' phần thưởng');
      resultStatus.dataset.state = '';
    }
  }

  function showDialogStatus(message, isError = false) {
    if (!dialogStatus) return;
    dialogStatus.textContent = message;
    dialogStatus.dataset.state = isError ? 'error' : 'success';
  }

  function openReward(reward) {
    selectedReward = reward;
    if (dialogTitle) dialogTitle.textContent = reward.name;
    if (dialogCost) dialogCost.textContent = formatInteger(reward.pointsCost) + ' điểm';
    if (dialogNote) {
      dialogNote.textContent = member
        ? 'Điểm sẽ chỉ bị trừ sau khi bạn xác nhận đổi. Phần thưởng chỉ đổi được một lần cho mỗi tài khoản.'
        : 'Đăng nhập tài khoản thành viên để kiểm tra số dư và xác nhận đổi điểm.';
    }
    if (redeemButton) redeemButton.textContent = member ? 'Xác nhận đổi điểm' : 'Đăng nhập để đổi';
    showDialogStatus('');
    if (typeof dialog?.showModal === 'function') dialog.showModal();
  }

  async function redeemSelectedReward() {
    if (!selectedReward) return;
    if (!member) {
      window.location.assign('account.html#login');
      return;
    }
    redeemButton.disabled = true;
    try {
      const response = await request('loyalty/redeem', {
        method: 'POST',
        body: JSON.stringify({ rewardId: selectedReward.id }),
      });
      const payload = await window.GocDeskApi.json(response);
      if (!response.ok) throw new Error(payload.message || 'Không thể đổi phần thưởng.');
      const redemption = payload.data?.redemption;
      const confirmation = redemption?.voucherCode
        ? 'Đã đổi thành công. Mã voucher: ' + redemption.voucherCode
        : 'Đã gửi yêu cầu đổi điểm. Phần thưởng đang chờ xử lý.';
      showDialogStatus(confirmation);
      if (redemption?.voucherCode && dialogStatus) {
        const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Sao chép mã';
        copy.addEventListener('click', async () => {
          let message;
          try {
            await navigator.clipboard.writeText(redemption.voucherCode);
            message = 'Đã sao chép mã voucher: ' + redemption.voucherCode;
          } catch {
            message = 'Mã voucher của bạn: ' + redemption.voucherCode;
          }
          const firstText = [...dialogStatus.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
          if (firstText) firstText.nodeValue = message + ' ';
          else dialogStatus.prepend(document.createTextNode(message + ' '));
          dialogStatus.dataset.state = 'success';
        });
        const use = document.createElement('a');
        use.href = 'cart.html?voucher=' + encodeURIComponent(redemption.voucherCode);
        use.textContent = 'Dùng voucher trong giỏ hàng';
        dialogStatus.append(document.createTextNode(' '), copy, document.createTextNode(' '), use);
      }
      if (dialogNote) dialogNote.textContent = 'Giao dịch đã được lưu trong lịch sử điểm thưởng.';
      await loadMember();
    } catch (error) {
      showDialogStatus(error.message || 'Không thể đổi phần thưởng.', true);
    } finally {
      redeemButton.disabled = false;
    }
  }

  async function loadMember() {
    let currentUser;
    try {
      const auth = await readData('auth/me');
      currentUser = auth?.user;
    } catch {
      member = null;
      return;
    }
    if (currentUser?.role !== 'member') {
      member = null;
      return;
    }
    try {
      member = (await readData('loyalty/me'))?.overview || null;
      if (!overview || !member) return;
      let summary = overview.querySelector('.member-points-live');
      if (!summary) {
        summary = document.createElement('div');
        summary.className = 'member-points-live';
        summary.setAttribute('aria-live', 'polite');
        overview.append(summary);
      }
      summary.replaceChildren();
      const balance = document.createElement('strong');
      balance.textContent = 'Số dư: ' + formatInteger(member.pointsBalance) + ' điểm';
      summary.append(balance);
      const tier = document.createElement('span');
      tier.textContent = member.tier?.name ? 'Hạng: ' + member.tier.name : 'Chưa có hạng thành viên.';
      summary.append(tier);
    } catch {
      member = null;
    }
  }

  async function loadPublicData() {
    const results = await Promise.allSettled([
      readData('loyalty/tiers'),
      readData('loyalty/rewards'),
      readData('loyalty/rules'),
    ]);
    const [tiersResult, rewardsResult, rulesResult] = results;
    if (tiersResult.status === 'fulfilled') {
      renderTiers(tiersResult.value?.tiers || []);
    } else {
      renderTiers([]);
      const empty = tierGrid.querySelector('.reward-empty');
      empty.textContent = tiersResult.reason?.message || 'Không tải được hạng thành viên.';
      empty.dataset.state = 'error';
    }
    if (rewardsResult.status === 'fulfilled') {
      renderRewards(rewardsResult.value?.rewards || []);
    } else {
      renderRewards([]);
      const empty = rewardGrid.querySelector('.reward-empty');
      empty.textContent = rewardsResult.reason?.message || 'Không tải được phần thưởng.';
      empty.dataset.state = 'error';
      if (resultStatus) resultStatus.dataset.state = 'error';
    }
    if (rulesResult.status === 'fulfilled') {
      const rules = new Map((rulesResult.value?.rules || []).map((rule) => [rule.code, rule.parameters]));
      const earn = rules.get('order_earn_rate')?.spendPerPoint;
      const discount = rules.get('point_discount_value')?.discountPerPoint;
      const cap = rules.get('redemption_cap')?.percent;
      if (rulesNote) {
        rulesNote.textContent = earn && discount && cap
          ? 'Tích ' + formatInteger(earn) + ' ₫ tiền hàng sau voucher nhận 1 điểm. Mỗi điểm giảm ' + formatInteger(discount) + ' ₫; dùng điểm tối đa ' + cap + '% tiền hàng sau voucher.'
          : 'Thể lệ tích và đổi điểm sẽ được cập nhật sau.';
      }
      const how = document.querySelector('#rewards-how .rewards-steps');
      if (how && earn && discount && cap) {
        const steps = how.querySelectorAll('.rewards-step p');
        if (steps[1]) steps[1].textContent = 'Đơn hoàn tất được cộng 1 điểm cho mỗi ' + formatInteger(earn) + ' ₫ tiền hàng sau voucher.';
        if (steps[2]) steps[2].textContent = 'Mỗi điểm giảm ' + formatInteger(discount) + ' ₫; tổng giảm bằng điểm tối đa ' + cap + '% tiền hàng sau voucher.';
      }
    } else if (rulesNote) {
      rulesNote.textContent = 'Không tải được thể lệ tích điểm. Vui lòng thử lại sau.';
      rulesNote.dataset.state = 'error';
    }
    const faqAnswer = document.querySelector('#rewards-faq details:last-of-type p');
    if (faqAnswer) faqAnswer.textContent = 'Số điểm và điều kiện đổi được kiểm tra khi bạn xác nhận giao dịch. Mã voucher sẽ hiển thị sau khi đổi thành công.';
  }

  for (const button of filterButtons) {
    button.addEventListener('click', () => applyFilter(button.dataset.rewardFilter));
  }
  for (const button of dialog?.querySelectorAll('[data-close-reward]') || []) {
    button.addEventListener('click', () => dialog.close());
  }
  redeemButton?.addEventListener('click', redeemSelectedReward);
  dialog?.addEventListener('close', () => { selectedReward = null; });

  Promise.all([loadMember(), loadPublicData()])
    .catch(() => {})
    .finally(() => document.body.classList.remove('rewards-live-pending'));
})();
