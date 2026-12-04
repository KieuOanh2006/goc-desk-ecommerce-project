(() => {
  const status = document.getElementById('review-status');
  const list = document.getElementById('review-list');
  const filter = document.getElementById('review-state');
  const refresh = document.getElementById('review-refresh');
  const loadMore = document.getElementById('review-load-more');
  if (!status || !list || !window.GocDeskApi || !window.GDAdminAuth) return;

  let nextBeforeId = null;
  let hasMore = false;
  let requestGeneration = 0;
  const pendingReviewIds = new Set();

  function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  async function request(path, options) {
    const response = await window.GocDeskApi.request(window.GDAdminAuth.getApiEndpoint(path), options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload.data || {};
  }
  async function load({ append = false } = {}) {
    if (append && (!hasMore || !nextBeforeId)) return;
    const generation = ++requestGeneration;
    if (!append) nextBeforeId = null;
    refresh.disabled = true;
    loadMore.disabled = true;
    try {
      await window.GDAdminAuth.ready;
      const params = new URLSearchParams({ status: filter.value, limit: '50' });
      if (append && nextBeforeId) params.set('beforeId', nextBeforeId);
      const data = await request('admin/reviews?' + params, { cache: 'no-store' });
      if (generation !== requestGeneration) return;
      const reviews = data.reviews || [];
      if (!append) list.replaceChildren();
      if (!reviews.length && !append) list.append(element('p', 'review-empty', 'Không có đánh giá ở trạng thái này.'));
      for (const review of reviews) {
        const card = element('article', 'review-card'); card.dataset.reviewId = review.id;
        const heading = element('div', 'review-card-heading');
        const product = element('a', '', review.productName); product.href = 'product-detail.html#' + encodeURIComponent(review.productSlug);
        heading.append(product, element('span', 'review-rating', `${review.rating} / 5 sao`));
        card.append(heading, element('p', 'review-member', 'Thành viên #' + review.userId));
        if (review.title) card.append(element('h2', '', review.title));
        card.append(element('p', 'review-comment', review.comment || 'Không kèm nhận xét.'));
        const proof = review.purchaseVerified
          ? `✓ Đã xác minh đơn đã giao · ${[review.purchasedVariant, review.purchasedSku].filter(Boolean).join(' · ')} · thưởng ${review.bonusPoints || 0} điểm`
          : 'Chưa xác minh được đơn hàng đã giao; không thể duyệt đánh giá này.';
        card.append(element('p', review.purchaseVerified ? 'review-purchase-proof' : 'review-purchase-proof is-unverified', proof));
        if (review.rejectionReason) card.append(element('p', 'review-rejection-reason', 'Lý do từ chối trước: ' + review.rejectionReason));
        const form = document.createElement('form'); form.className = 'review-response-form';
        const label = element('label', '', 'Phản hồi của Góc Desk');
        const response = document.createElement('textarea'); response.name = 'adminResponse'; response.maxLength = 3000; response.rows = 3; response.value = review.adminResponse || '';
        label.append(response); form.append(label);
        const reasonLabel = element('label', '', 'Lý do từ chối (bắt buộc khi từ chối)');
        const reason = document.createElement('textarea'); reason.name = 'rejectionReason'; reason.maxLength = 1000; reason.rows = 2;
        reason.value = review.moderationStatus === 'rejected' ? review.rejectionReason || '' : '';
        reasonLabel.append(reason); form.append(reasonLabel);
        const actions = element('div', 'review-actions');
        const approve = document.createElement('button'); approve.type = 'button'; approve.dataset.status = 'approved'; approve.textContent = 'Duyệt';
        const reject = document.createElement('button'); reject.type = 'button'; reject.dataset.status = 'rejected'; reject.textContent = 'Từ chối';
        if (review.moderationStatus !== 'pending' || !review.purchaseVerified) approve.disabled = true;
        if (review.moderationStatus !== 'pending') reject.disabled = true;
        if (pendingReviewIds.has(String(review.id))) { approve.disabled = true; reject.disabled = true; }
        actions.append(approve, reject); form.append(actions); card.append(form); list.append(card);
      }
      if (generation !== requestGeneration) return;
      nextBeforeId = data.beforeId || reviews.at(-1)?.id || null;
      hasMore = Boolean(data.hasMore);
      loadMore.hidden = !hasMore;
      loadMore.disabled = false;
      status.textContent = `Đã tải ${reviews.length} đánh giá.`; status.classList.remove('is-error');
    } catch (error) {
      if (generation !== requestGeneration) return;
      if (!append) list.replaceChildren();
      status.textContent = error.message || 'Không thể tải đánh giá.'; status.classList.add('is-error');
    } finally {
      if (generation === requestGeneration) { refresh.disabled = false; loadMore.disabled = false; }
    }
  }
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-status]');
    if (!button || button.disabled) return;
    const card = button.closest('.review-card');
    const reviewId = String(card.dataset.reviewId);
    if (pendingReviewIds.has(reviewId)) return;
    const actionButtons = [...card.querySelectorAll('button[data-status]')];
    const originalDisabled = actionButtons.map((action) => action.disabled);
    const actionGeneration = requestGeneration;
    pendingReviewIds.add(reviewId);
    actionButtons.forEach((action) => { action.disabled = true; });
    const form = button.closest('form');
    const response = form.elements.adminResponse.value.trim();
    const payload = { moderationStatus: button.dataset.status };
    if (response) payload.adminResponse = response;
    const rejectionReason = form.elements.rejectionReason.value.trim();
    if (button.dataset.status === 'rejected') payload.rejectionReason = rejectionReason;
    if (button.dataset.status === 'rejected' && !rejectionReason) {
      pendingReviewIds.delete(reviewId);
      actionButtons.forEach((action, index) => { action.disabled = originalDisabled[index]; });
      status.textContent = 'Nhập lý do từ chối để khách có thể chỉnh sửa và gửi lại.';
      status.classList.add('is-error');
      form.elements.rejectionReason.focus();
      return;
    }
    try {
      const result = await request('admin/reviews/' + encodeURIComponent(card.dataset.reviewId), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (button.dataset.status === 'approved' && result.review?.awardedPoints) status.textContent = `Đã duyệt và cộng ${result.review.awardedPoints} điểm cho thành viên.`;
      pendingReviewIds.delete(reviewId);
      await load();
    } catch (error) {
      pendingReviewIds.delete(reviewId);
      actionButtons.forEach((action, index) => { action.disabled = originalDisabled[index]; });
      if (actionGeneration === requestGeneration) {
        status.textContent = error.message || 'Không thể duyệt đánh giá.';
        status.classList.add('is-error');
      } else await load();
    }
  });
  loadMore.addEventListener('click', () => load({ append: true }));
  filter.addEventListener('change', () => load()); refresh.addEventListener('click', () => load());
  load();
})();
