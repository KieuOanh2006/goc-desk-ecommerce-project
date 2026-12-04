(() => {
  'use strict';

  const fallbackImage = 'images/hero-laptop-expanded.png';
  function videoMimeType(value) {
    if (typeof value !== 'string') return '';
    let pathname = value;
    try { pathname = new URL(value, globalThis.location?.href || 'https://gocdesk.invalid').pathname; } catch { return ''; }
    if (/\.(?:mp4|m4v)$/i.test(pathname)) return 'video/mp4';
    if (/\.webm$/i.test(pathname)) return 'video/webm';
    if (/\.(?:ogv|ogg)$/i.test(pathname)) return 'video/ogg';
    return '';
  }
  const safeMediaUrl = (value) => {
    if (typeof value !== 'string' || !value.trim()) return fallbackImage;
    const path = value.trim();
    if (/^https:\/\//i.test(path)) {
      try {
        const url = new URL(path);
        return url.protocol === 'https:' && !url.username && !url.password ? url.href : fallbackImage;
      } catch { return fallbackImage; }
    }
    return /^(?:\/?(?:images|Videos)\/)[^?#\\\u0000-\u001f]+$/u.test(path) && !path.split('/').includes('..')
      ? path.replace(/^\//, '') : fallbackImage;
  };

  function safePageHref(value) {
    if (typeof value !== 'string' || !value.trim()) return 'products.html';
    const href = value.trim();
    if (/^(?:https:\/\/[^\s]+|(?:index|products|product-detail|setup-3d|news|warranty|points|account|cart)\.html(?:[?#][^\s]*)?)$/i.test(href)) return href;
    return 'products.html';
  }

  async function list(path) {
    const response = await globalThis.GocDeskApi.request(path, { cache: 'no-store' });
    const payload = await globalThis.GocDeskApi.json(response);
    if (!response.ok || payload.success === false || !Array.isArray(payload.data)) {
      throw new Error(payload.message || 'Không thể tải nội dung Góc Desk.');
    }
    return payload.data;
  }

  function addParagraphs(parent, value) {
    const lines = String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      parent.append(paragraph);
    }
    if (!lines.length) {
      const paragraph = document.createElement('p');
      paragraph.textContent = 'Nội dung đang được cập nhật.';
      parent.append(paragraph);
    }
  }

  function renderFaq(items) {
    const panel = document.querySelector('.faq-panel');
    if (!panel || !items.length) return;
    panel.querySelectorAll('.faq-item').forEach((item) => item.remove());
    const count = panel.querySelector('.faq-panel-heading span:last-child');
    if (count) count.textContent = `${String(items.length).padStart(2, '0')} câu hỏi thường gặp`;
    items.forEach((item, index) => {
      const details = document.createElement('details');
      details.className = 'faq-item';
      details.name = 'home-faq';
      details.id = `faq-published-${index + 1}`;
      if (index === 0) details.open = true;
      const summary = document.createElement('summary');
      const number = document.createElement('span');
      number.className = 'faq-number';
      number.setAttribute('aria-hidden', 'true');
      number.textContent = String(index + 1).padStart(2, '0');
      const question = document.createElement('span');
      question.className = 'faq-question';
      question.textContent = item.title || 'Câu hỏi thường gặp';
      const icon = document.createElement('span');
      icon.className = 'faq-toggle-icon';
      icon.setAttribute('aria-hidden', 'true');
      summary.append(number, question, icon);
      const answer = document.createElement('div');
      answer.className = 'faq-answer';
      addParagraphs(answer, item.body);
      details.append(summary, answer);
      panel.append(details);
    });
  }

  function createArticle(item, categoryName) {
    const article = document.createElement('article');
    article.className = 'journal-article';
    const category = item.categorySlug || item.categoryId || 'journal';
    article.dataset.category = category;
    const articleId = `article-${item.slug}`;

    const link = document.createElement('a');
    link.className = 'journal-image-link';
    link.href = `#${articleId}`;
    link.dataset.readArticle = '';
    link.setAttribute('aria-label', `Đọc: ${item.title}`);
    const image = document.createElement('img');
    image.className = 'journal-article-image';
    image.src = safeMediaUrl(item.mediaUrl);
    image.alt = item.title;
    image.width = 800;
    image.height = 600;
    image.loading = 'lazy';
    image.decoding = 'async';
    link.append(image);

    const meta = document.createElement('p');
    meta.className = 'journal-article-meta';
    const published = item.publishedAt ? new Date(item.publishedAt) : null;
    meta.textContent = [categoryName, published && Number.isFinite(published.getTime()) ? published.toLocaleDateString('vi-VN') : ''].filter(Boolean).join(' · ');
    const heading = document.createElement('h3');
    const title = document.createElement('a');
    title.href = `#${articleId}`;
    title.dataset.readArticle = '';
    title.textContent = item.title || 'Bài viết';
    heading.append(title);

    const teaser = document.createElement('p');
    teaser.className = 'journal-article-teaser';
    teaser.textContent = String(item.body || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean)?.slice(0, 260) || '';

    const details = document.createElement('details');
    details.className = 'journal-reading';
    details.id = articleId;
    const summary = document.createElement('summary');
    summary.textContent = item.contentType === 'video' ? 'Xem nội dung' : 'Đọc bài viết';
    const body = document.createElement('div');
    body.className = 'journal-reading-body';
    addParagraphs(body, item.body);
    if (item.contentType === 'video' && item.mediaUrl) {
      const media = document.createElement('a');
      media.href = safeMediaUrl(item.mediaUrl);
      media.target = '_blank';
      media.rel = 'noopener noreferrer';
      media.textContent = 'Mở video';
      body.prepend(media);
    }
    details.append(summary, body);
    article.append(link, meta, heading, teaser, details);
    return article;
  }

  function renderArticles(articles, categories) {
    const main = document.querySelector('.journal-main');
    const index = document.getElementById('news-index');
    const fieldset = index?.querySelector('.journal-filters');
    if (!main || !index || !fieldset || !articles.length) return;
    const categoryMap = new Map(categories.map((item) => [String(item.id), item]));
    const groups = new Map();
    for (const article of articles) {
      const category = categoryMap.get(String(article.categoryId));
      const key = category?.slug || 'journal';
      if (!groups.has(key)) groups.set(key, { category, articles: [] });
      groups.get(key).articles.push(article);
    }

    fieldset.replaceChildren();
    const legend = document.createElement('legend');
    legend.className = 'journal-visually-hidden';
    legend.textContent = 'Lọc bài viết theo chủ đề';
    fieldset.append(legend);
    const filterValues = [['all', 'Tất cả', articles.length], ...[...groups.entries()].map(([key, group]) => [key, group.category?.name || 'Khác', group.articles.length])];
    for (const [indexValue, [value, label, count]] of filterValues.entries()) {
      const input = document.createElement('input');
      input.className = 'journal-filter-input';
      input.type = 'radio';
      input.name = 'news-filter';
      input.id = `news-filter-api-${indexValue}`;
      input.value = value;
      input.checked = indexValue === 0;
      const tag = document.createElement('label');
      tag.htmlFor = input.id;
      tag.append(document.createTextNode(`${label} `));
      const sup = document.createElement('sup');
      sup.textContent = String(count).padStart(2, '0');
      tag.append(sup);
      fieldset.append(input, tag);
    }

    main.querySelectorAll('.journal-topic').forEach((topic) => topic.remove());
    const credit = main.querySelector('.journal-image-credit');
    for (const [key, group] of groups) {
      const section = document.createElement('section');
      section.className = 'journal-topic';
      section.dataset.topic = key;
      const heading = document.createElement('div');
      heading.className = 'journal-topic-heading';
      const title = document.createElement('h2');
      title.textContent = group.category?.name || 'Bài viết';
      heading.append(title);
      const listRoot = document.createElement('div');
      listRoot.className = 'journal-articles';
      group.articles.forEach((article) => listRoot.append(createArticle(article, group.category?.name || 'Góc Desk')));
      section.append(heading, listRoot);
      main.insertBefore(section, credit || null);
    }
    index.querySelector('#news-latest-title')?.replaceChildren(document.createTextNode('Chuyện ở góc bàn'));
  }

  function renderPolicies(items) {
    const root = document.querySelector('[data-published-policies]');
    if (!root || !items.length) return;
    root.replaceChildren();
    for (const item of items) {
      const section = document.createElement('section');
      section.className = 'warranty-published-policy';
      const heading = document.createElement('h2');
      heading.textContent = item.title || 'Chính sách';
      const body = document.createElement('div');
      addParagraphs(body, item.body);
      section.append(heading, body);
      root.append(section);
    }
    root.hidden = false;
  }

  function renderBanners(items) {
    const slides = [...document.querySelectorAll('[data-carousel-slide]')];
    const slots = Array(slides.length).fill(null);
    const unassigned = [];
    for (const item of items) {
      const metadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
      const position = Number(metadata.position) - 1;
      if (Number.isInteger(position) && position >= 0 && position < slides.length && !slots[position]) slots[position] = item;
      else unassigned.push(item);
    }
    for (const item of unassigned) {
      const nextSlot = slots.findIndex((slot) => slot === null);
      if (nextSlot < 0) break;
      slots[nextSlot] = item;
    }
    if (items.length) slides.forEach((slide) => { slide.hidden = true; });
    for (const [index, item] of slots.entries()) {
      if (!item) continue;
      const slide = slides[index];
      if (!slide) continue;
      slide.hidden = false;
      const image = slide.querySelector('img');
      const heading = slide.querySelector('.home-promo-copy strong, h2, h3');
      const body = slide.querySelector('.home-promo-kicker, p');
      const link = slide.querySelector('a');
      const button = slide.querySelector('.home-promo-link');
      const metadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
      if (image && item.mediaUrl) image.src = safeMediaUrl(item.mediaUrl);
      if (heading && item.title) heading.textContent = item.title;
      if (body && item.body) body.textContent = item.body;
      if (link) {
        if (metadata.href) link.href = safePageHref(metadata.href);
        if (metadata.buttonLabel && button) button.textContent = String(metadata.buttonLabel).slice(0, 80);
      }
    }
    const dots = [...document.querySelectorAll('[data-carousel-dot]')];
    dots.forEach((dot, index) => { dot.hidden = Boolean(slides[index]?.hidden); });
  }

  function renderVideos(items) {
    const slots = [...document.querySelectorAll('[data-content-video-slot]')];
    if (items.length) slots.forEach((slot) => { slot.hidden = true; });
    const unassigned = [];
    for (const item of items) {
      const metadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
      if (metadata.position) {
        const slot = slots.find((candidate) => candidate.dataset.contentVideoSlot === metadata.position);
        if (!slot) continue;
        slot.hidden = false;
        slot.dataset.contentVideoLoaded = 'true';
        const source = slot.querySelector('source');
        if (source && item.mediaUrl) {
          source.src = safeMediaUrl(item.mediaUrl);
          const mime = videoMimeType(item.mediaUrl);
          if (mime) source.type = mime;
          else source.removeAttribute?.('type');
        }
        if (item.title) slot.setAttribute('aria-label', item.title);
        const link = slot.closest('a');
        if (link && metadata.href) link.href = safePageHref(metadata.href);
        slot.load?.();
      } else unassigned.push(item);
    }
    for (const item of unassigned) {
      const slot = slots.find((candidate) => !candidate.dataset.contentVideoLoaded);
      if (!slot) break;
      slot.hidden = false;
      slot.dataset.contentVideoLoaded = 'true';
      const source = slot.querySelector('source');
      if (source && item.mediaUrl) {
        source.src = safeMediaUrl(item.mediaUrl);
        const mime = videoMimeType(item.mediaUrl);
        if (mime) source.type = mime;
        else source.removeAttribute?.('type');
      }
      if (item.title) slot.setAttribute('aria-label', item.title);
      slot.load?.();
    }
  }

  const statusTargets = {
    faq: '.faq-panel',
    policy: '[data-published-policies]',
    banner: 'main',
    video: 'main',
    articles: '.journal-main',
  };

  function reportStatus(kind, result) {
    if (typeof document.querySelector !== 'function') return;
    const target = document.querySelector(statusTargets[kind]);
    if (!target) return;
    const key = `content-${kind}`;
    let notice = target.querySelector?.(`[data-content-status="${key}"]`);
    if (result.status === 'fulfilled') {
      notice?.remove();
      return;
    }
    if (!notice) {
      notice = document.createElement('p');
      notice.dataset.contentStatus = key;
      notice.className = 'api-content-status';
      notice.setAttribute('role', 'status');
      target.prepend(notice);
    }
    const unavailable = result.status === 'rejected';
    const labels = { faq: 'câu hỏi thường gặp', policy: 'chính sách bảo hành', banner: 'banner', video: 'video', articles: 'bài viết' };
    notice.textContent = unavailable
      ? `Chưa thể tải ${labels[kind]} mới. Nội dung đang có trên trang vẫn được giữ.`
      : `Chưa có ${labels[kind]} mới để thay nội dung đang có.`;
  }

  const contentTasks = [];
  const addTask = (kind, task) => contentTasks.push([kind, task]);
  if (document.querySelector('.faq-panel')) {
    addTask('faq', list('contents?contentType=faq&limit=100').then((items) => { renderFaq(items); return items; }));
  }
  if (document.querySelector('[data-published-policies]')) {
    addTask('policy', list('contents?contentType=policy&limit=100').then((items) => { renderPolicies(items); return items; }));
  }
  if (document.querySelectorAll('[data-carousel-slide]').length) {
    addTask('banner', list('contents?contentType=banner&limit=100').then((items) => { renderBanners(items); return items; }));
  }
  if (document.querySelectorAll('[data-content-video-slot]').length) {
    addTask('video', list('contents?contentType=video&limit=100').then((items) => { renderVideos(items); return items; }));
  }
  if (document.querySelector('#news-index') && document.querySelector('.journal-main')) {
    addTask('articles', Promise.all([list('articles?limit=100'), list('article-categories?limit=100')])
      .then(([articles, categories]) => { renderArticles(articles, categories); return articles; }));
  }
  const ready = Promise.allSettled(contentTasks.map(([, task]) => task)).then((results) => {
    results.forEach((result, index) => reportStatus(contentTasks[index][0], result));
    return results;
  });

  globalThis.GocDeskContent = Object.freeze({ ready, safeMediaUrl, safePageHref });
})();
