(() => {
  'use strict';

  const area = document.getElementById('admin-area');
  if (!area) return;

  const byId = (id) => document.getElementById(id);
  const status = byId('content-status');
  const articleForm = byId('article-form');
  const categoryForm = byId('category-form');
  const websiteForm = byId('website-form');
  const records = { articles: [], categories: [], website: [] };
  let activeView = 'articles';

  function announce(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function slugify(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '').slice(0, 240);
  }

  async function request(path, options) {
    const response = await window.GocDeskApi.request(path, options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok || payload.success === false) throw new Error(payload.message || 'Không thể lưu nội dung.');
    return payload;
  }

  function inputValue(form, name) {
    return String(form.elements[name]?.value || '').trim();
  }

  function setFormRecord(form, record, fields) {
    form.reset();
    form.dataset.recordId = record.id;
    for (const field of fields) {
      const control = form.elements[field];
      if (control) control.value = record[field] == null ? '' : String(record[field]);
    }
    if (form === websiteForm) {
      const metadata = record.metadata && typeof record.metadata === 'object' ? record.metadata : {};
      form.elements.href.value = metadata.href || '';
      form.elements.buttonLabel.value = metadata.buttonLabel || '';
      if (record.contentType === 'banner' && metadata.position != null) form.elements.bannerPosition.value = String(metadata.position);
      if (record.contentType === 'video' && metadata.position) form.elements.videoPosition.value = metadata.position;
      updateWebsitePositionFields(record.contentType);
    }
  }

  function makeButton(label, action, id) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.action = action;
    button.dataset.id = id;
    return button;
  }

  function appendEntry(root, titleText, detailText, actions) {
    const item = document.createElement('article');
    item.className = 'content-item';
    const copy = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = titleText || 'Chưa có tiêu đề';
    const detail = document.createElement('p');
    detail.textContent = detailText;
    copy.append(title, detail);
    const buttons = document.createElement('div');
    buttons.className = 'content-item-actions';
    for (const button of actions) buttons.append(button);
    item.append(copy, buttons);
    root.append(item);
  }

  function showEmpty(root, message) {
    if (root.childElementCount) return;
    const empty = document.createElement('p');
    empty.className = 'content-empty';
    empty.textContent = message;
    root.append(empty);
  }

  function renderCategories() {
    const select = articleForm.elements.categoryId;
    const current = select.value;
    select.replaceChildren(new Option('Chưa phân loại', ''));
    for (const category of records.categories) select.add(new Option(category.name, category.id));
    if (records.categories.some((category) => category.id === current)) select.value = current;

    const root = byId('category-list');
    root.replaceChildren();
    for (const category of records.categories) {
      appendEntry(root, category.name, category.slug, [
        makeButton('Sửa', 'edit-category', category.id),
        makeButton('Xóa', 'delete-category', category.id),
      ]);
    }
    showEmpty(root, 'Chưa có chủ đề bài viết. Có thể tạo chủ đề mới từ biểu mẫu này.');
  }

  function renderArticles() {
    const root = byId('article-list');
    root.replaceChildren();
    for (const article of records.articles) {
      const category = records.categories.find((item) => item.id === article.categoryId)?.name || 'Chưa phân loại';
      const type = article.contentType === 'video' ? 'Video' : 'Bài viết';
      const visibility = { draft: 'Bản nháp', published: 'Đã xuất bản', hidden: 'Đã ẩn' }[article.status] || 'Chưa xác định';
      appendEntry(root, article.title, `${category} · ${type} · ${visibility}`, [
        makeButton('Sửa', 'edit-article', article.id),
        makeButton('Xóa', 'delete-article', article.id),
      ]);
    }
    showEmpty(root, 'Chưa có bài viết. Tạo bản nháp để bắt đầu.');
  }

  function renderWebsiteContent() {
    const root = byId('website-list');
    root.replaceChildren();
    for (const item of records.website) {
      const metadata = item.metadata && typeof item.metadata === 'object' ? item.metadata : {};
      const position = item.contentType === 'banner' && metadata.position != null && Number.isInteger(Number(metadata.position))
        ? `Banner trang chủ ${metadata.position}`
        : item.contentType === 'video' && metadata.position === 'home-community' ? 'Video cộng đồng trang chủ'
          : item.contentType === 'video' && metadata.position === 'news-feature' ? 'Video nổi bật trang tin tức' : '';
      const types = { banner: 'Banner', video: 'Video', policy: 'Chính sách', faq: 'Câu hỏi thường gặp' };
      const visibility = { draft: 'Bản nháp', published: 'Đã xuất bản', hidden: 'Đã ẩn' }[item.status] || 'Chưa xác định';
      appendEntry(root, item.title || item.contentKey, [item.contentKey, types[item.contentType] || 'Nội dung', position, visibility].filter(Boolean).join(' · '), [
        makeButton('Sửa', 'edit-website', item.id),
        makeButton('Xóa', 'delete-website', item.id),
      ]);
    }
    showEmpty(root, 'Chưa có banner, video, chính sách hoặc FAQ. Tạo nội dung mới từ biểu mẫu này.');
  }

  async function load() {
    announce('Đang tải nội dung từ cửa hàng…');
    try {
      const [articles, categories, website] = await Promise.all([
        request('admin/articles?limit=100'),
        request('admin/article-categories?limit=100'),
        request('admin/contents?limit=100'),
      ]);
      records.articles = articles.data || [];
      records.categories = categories.data || [];
      records.website = website.data || [];
      renderCategories();
      renderArticles();
      renderWebsiteContent();
      announce('Nội dung đã đồng bộ với Backend.');
    } catch (error) {
      announce(error.message || 'Không thể tải nội dung từ Backend.', true);
      for (const id of ['article-list', 'category-list', 'website-list']) {
        const root = byId(id);
        root.replaceChildren();
        showEmpty(root, 'Không có dữ liệu mẫu hiển thị. Kiểm tra Backend và MySQL rồi tải lại.');
      }
    }
  }

  function resetForm(form) {
    form.reset();
    delete form.dataset.recordId;
    if (form === websiteForm) updateWebsitePositionFields(inputValue(form, 'contentType'));
  }

  function updateWebsitePositionFields(contentType = inputValue(websiteForm, 'contentType')) {
    for (const field of websiteForm.querySelectorAll('[data-content-position]')) {
      field.hidden = field.dataset.contentPosition !== contentType;
    }
  }

  function setView(view) {
    activeView = view;
    for (const button of document.querySelectorAll('[data-content-view]')) {
      if (button.dataset.contentView === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    for (const panel of document.querySelectorAll('[data-content-panel]')) panel.hidden = panel.dataset.contentPanel !== view;
    const labels = { articles: 'Bài viết & video', categories: 'Chủ đề bài viết', website: 'Banner, video, chính sách & FAQ' };
    byId('content-title').textContent = labels[view];
    byId('content-breadcrumb').textContent = labels[view];
    byId('content-description').textContent = view === 'articles'
      ? 'Soạn nội dung, lưu bản nháp rồi xuất bản lên website.'
      : view === 'categories' ? 'Tạo chủ đề để nhóm bài viết và video.' : 'Quản lý nội dung đã xuất bản trên trang chủ, tin tức, FAQ và chính sách.';
    byId('content-new').hidden = view === 'categories';
  }

  async function submitArticle(event) {
    event.preventDefault();
    const title = inputValue(articleForm, 'title');
    const body = inputValue(articleForm, 'body');
    const record = {
      title,
      slug: inputValue(articleForm, 'slug') || slugify(title),
      categoryId: inputValue(articleForm, 'categoryId') || null,
      contentType: inputValue(articleForm, 'contentType'),
      body: body || null,
      mediaUrl: inputValue(articleForm, 'mediaUrl') || null,
      status: inputValue(articleForm, 'status'),
    };
    const id = articleForm.dataset.recordId;
    try {
      await request(id ? `admin/articles/${encodeURIComponent(id)}` : 'admin/articles', {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify(record),
      });
      resetForm(articleForm);
      await load();
      announce(id ? 'Đã cập nhật bài viết.' : 'Đã tạo bài viết.');
    } catch (error) { announce(error.message, true); }
  }

  async function submitCategory(event) {
    event.preventDefault();
    const name = inputValue(categoryForm, 'name');
    const record = { name, slug: inputValue(categoryForm, 'slug') || slugify(name), description: inputValue(categoryForm, 'description') || null };
    const id = categoryForm.dataset.recordId;
    try {
      await request(id ? `admin/article-categories/${encodeURIComponent(id)}` : 'admin/article-categories', {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify(record),
      });
      resetForm(categoryForm);
      await load();
      announce(id ? 'Đã cập nhật chủ đề.' : 'Đã tạo chủ đề bài viết.');
    } catch (error) { announce(error.message, true); }
  }

  async function submitWebsiteContent(event) {
    event.preventDefault();
    const metadata = {};
    if (inputValue(websiteForm, 'href')) metadata.href = inputValue(websiteForm, 'href');
    if (inputValue(websiteForm, 'buttonLabel')) metadata.buttonLabel = inputValue(websiteForm, 'buttonLabel');
    const contentType = inputValue(websiteForm, 'contentType');
    if (contentType === 'banner' && inputValue(websiteForm, 'bannerPosition')) metadata.position = Number(inputValue(websiteForm, 'bannerPosition'));
    if (contentType === 'video' && inputValue(websiteForm, 'videoPosition')) metadata.position = inputValue(websiteForm, 'videoPosition');
    const record = {
      contentKey: inputValue(websiteForm, 'contentKey'),
      contentType,
      title: inputValue(websiteForm, 'title') || null,
      body: inputValue(websiteForm, 'body') || null,
      mediaUrl: inputValue(websiteForm, 'mediaUrl') || null,
      metadata: Object.keys(metadata).length ? metadata : null,
      status: inputValue(websiteForm, 'status'),
    };
    const id = websiteForm.dataset.recordId;
    try {
      await request(id ? `admin/contents/${encodeURIComponent(id)}` : 'admin/contents', {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify(record),
      });
      resetForm(websiteForm);
      await load();
      announce(id ? 'Đã cập nhật nội dung website.' : 'Đã tạo nội dung website.');
    } catch (error) { announce(error.message, true); }
  }

  async function removeRecord(path, label) {
    if (!window.confirm(`Xóa ${label} này?`)) return;
    try {
      await request(path, { method: 'DELETE' });
      await load();
      announce(`Đã xóa ${label}.`);
    } catch (error) { announce(error.message, true); }
  }

  articleForm.addEventListener('submit', submitArticle);
  categoryForm.addEventListener('submit', submitCategory);
  websiteForm.addEventListener('submit', submitWebsiteContent);
  websiteForm.elements.contentType.addEventListener('change', () => updateWebsitePositionFields());
  for (const form of [articleForm, categoryForm, websiteForm]) form.addEventListener('reset', () => delete form.dataset.recordId);
  updateWebsitePositionFields();

  document.querySelectorAll('[data-content-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.contentView)));
  byId('content-new').addEventListener('click', () => {
    resetForm(activeView === 'articles' ? articleForm : websiteForm);
    (activeView === 'articles' ? articleForm : websiteForm).scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const record = records[activeView].find((item) => item.id === button.dataset.id);
    if (!record) return;
    if (button.dataset.action === 'edit-article') {
      setFormRecord(articleForm, record, ['title', 'slug', 'categoryId', 'contentType', 'body', 'mediaUrl', 'status']);
      byId('article-form-title').textContent = 'Chỉnh sửa bài viết hoặc video';
      setView('articles');
      articleForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (button.dataset.action === 'edit-category') {
      setFormRecord(categoryForm, record, ['name', 'slug', 'description']);
      categoryForm.querySelector('h2').textContent = 'Chỉnh sửa chủ đề bài viết';
      setView('categories');
      categoryForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (button.dataset.action === 'edit-website') {
      setFormRecord(websiteForm, record, ['contentKey', 'title', 'contentType', 'body', 'mediaUrl', 'status']);
      setView('website');
      websiteForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (button.dataset.action === 'delete-article') {
      removeRecord(`admin/articles/${encodeURIComponent(record.id)}`, 'bài viết');
    } else if (button.dataset.action === 'delete-category') {
      removeRecord(`admin/article-categories/${encodeURIComponent(record.id)}`, 'chủ đề');
    } else if (button.dataset.action === 'delete-website') {
      removeRecord(`admin/contents/${encodeURIComponent(record.id)}`, 'nội dung website');
    }
  });

  byId('admin-auth-status')?.querySelector('button')?.addEventListener('click', load);
  window.GDAdminAuth.ready.then((user) => { if (user) load(); });
})();
