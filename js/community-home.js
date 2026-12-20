(() => {
  const section = document.getElementById('community-setups');
  if (!section || !window.GocDeskApi) return;
  const grid = document.getElementById('community-grid');
  const status = document.getElementById('community-status');
  const more = document.getElementById('community-more');
  const retry = document.getElementById('community-retry');
  let cursor = null;
  let busy = false;
  const seen = new Set();
  const node = (tag, text, className) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; };
  function card(share) {
    const article = node('article', undefined, 'community-card');
    const image = node('img');
    image.loading = 'lazy'; image.width = 640; image.height = 400; image.alt = share.title;
    try { image.src = window.GocDeskApi.url(share.previewUrl || `setup-shares/${encodeURIComponent(share.publicId)}/preview`); } catch { image.hidden = true; }
    image.addEventListener('error', () => { image.hidden = true; article.classList.add('community-no-preview'); });
    const body = node('div', undefined, 'community-card-body');
    const count = Number(share.ratingCount) || 0;
    body.append(node('h3', share.title), node('p', 'Bởi ' + share.authorName, 'community-author'), node('p', count ? `★ ${Number(share.averageRating).toFixed(1)} / 5 · ${count} lượt đánh giá` : 'Chưa có đánh giá', 'community-rating'));
    const link = node('a', 'Xem góc setup ↗'); link.href = 'setup-3d.html?share=' + encodeURIComponent(share.publicId);
    body.append(link); article.append(image, body); return article;
  }
  async function load() {
    if (busy) return;
    busy = true; more.disabled = true; retry.hidden = true;
    section.setAttribute('aria-busy', 'true'); status.textContent = 'Đang tải góc setup…';
    try {
      const params = new URLSearchParams({ limit: '6' }); if (cursor) params.set('cursor', cursor);
      const response = await window.GocDeskApi.request('setup-shares?' + params, { cache: 'no-store' });
      const payload = await window.GocDeskApi.json(response);
      if (!response.ok) throw new Error(payload.message || 'Chưa thể tải các góc setup.');
      if (!Array.isArray(payload.data?.shares)) throw new Error('Dữ liệu chưa hợp lệ. Vui lòng thử lại.');
      for (const share of payload.data.shares) { if (seen.has(share.publicId)) continue; grid.append(card(share)); seen.add(share.publicId); }
      cursor = payload.data.nextCursor || null; more.hidden = !cursor;
      status.textContent = seen.size ? `Đã tải ${seen.size} góc setup.` : 'Chưa có góc setup nào. Hãy là người đầu tiên chia sẻ!';
    } catch (error) { status.textContent = error.message; retry.hidden = false; more.hidden = true; }
    finally { busy = false; more.disabled = false; section.removeAttribute('aria-busy'); }
  }
  more.addEventListener('click', load); retry.addEventListener('click', load);
  if ('IntersectionObserver' in window) { const observer = new IntersectionObserver((entries) => { if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); load(); } }, { rootMargin: '200px' }); observer.observe(section); } else load();
})();
