(async function (catalog) {
  'use strict';
  const root = document.getElementById('api-product-detail');
  const legacyDetails = document.querySelector('.subpage-body:not(#api-product-detail)');
  if (!root) return;
  root.hidden = false;
  root.setAttribute('role', 'status');
  root.textContent = 'Đang tải thông tin sản phẩm…';
  if (legacyDetails) legacyDetails.hidden = true;

  function textElement(tagName, className, value) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = value || '';
    return element;
  }

  function showMessage(message) {
    root.replaceChildren(textElement('p', 'catalog-status', message));
    if (legacyDetails) legacyDetails.hidden = true;
  }

  function specificationRows(value) {
    let data = value;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { data = null; }
    }
    if (Array.isArray(data)) return data.map((item) => Array.isArray(item) ? [item[0], item[1]] : [item?.name, item?.value]);
    if (data && typeof data === 'object') return Object.entries(data);
    return [];
  }

  async function appendRelatedProducts(article, product) {
    let relatedProducts = [];
    try {
      const response = await globalThis.GocDeskApi.request(`recommendations?productSlug=${encodeURIComponent(product.slug)}&limit=4`, { cache: 'no-store' });
      const payload = await globalThis.GocDeskApi.json(response);
      if (response.ok && Array.isArray(payload.data?.products)) relatedProducts = payload.data.products;
    } catch (_) { /* Related products are optional; keep the product page available. */ }
    if (!relatedProducts.length) return;

    const section = document.createElement('section'); section.className = 'related';
    section.setAttribute('aria-label', 'Sản phẩm liên quan');
    const heading = document.createElement('div'); heading.className = 'section-heading';
    const headingCopy = document.createElement('div');
    headingCopy.append(textElement('span', 'eyebrow', 'KHÁM PHÁ THÊM'), textElement('h2', '', 'Sản phẩm liên quan'));
    const allLink = document.createElement('a'); allLink.className = 'related-all'; allLink.href = 'products.html#catalog'; allLink.textContent = 'Tất cả sản phẩm ↗';
    heading.append(headingCopy, allLink);

    const grid = document.createElement('div'); grid.className = 'related-grid';
    for (const item of relatedProducts) {
      const card = document.createElement('article'); card.className = 'product-card';
      const link = document.createElement('a'); link.className = 'card-link'; link.href = `product-detail.html#${encodeURIComponent(item.slug)}`;
      const imageWrap = document.createElement('div'); imageWrap.className = 'card-image';
      const image = document.createElement('img'); image.src = catalog.safeImageUrl(item.imageUrl); image.alt = item.name; image.width = 600; image.height = 600; image.loading = 'lazy';
      const arrow = textElement('span', 'card-arrow', '↗'); arrow.setAttribute('aria-hidden', 'true');
      imageWrap.append(image, arrow);
      const copy = document.createElement('div'); copy.className = 'card-copy';
      copy.append(
        textElement('span', 'eyebrow', item.reason || item.categoryName || 'Gợi ý cho bạn'),
        textElement('h3', '', item.name),
        textElement('p', 'card-description', item.shortDescription || ''),
        textElement('p', 'price', catalog.money(Number(item.effectivePrice || 0))),
      );
      link.append(imageWrap, copy); card.append(link); grid.append(card);
    }
    section.append(heading, grid);
    article.append(section);
  }

  function render(product, variants, requestedVariantId) {
    const article = document.createElement('article');
    article.className = 'product-detail';
    article.id = product.slug;
    const breadcrumb = document.createElement('div');
    breadcrumb.className = 'breadcrumb';
    const home = document.createElement('a'); home.href = 'index.html'; home.textContent = 'Trang chủ';
    const category = (catalog.categories || []).find((item) => item.id === product.categorySlug);
    const categoryLabel = document.createElement(category ? 'a' : 'span');
    if (category) categoryLabel.href = `products.html?category=${encodeURIComponent(product.categorySlug)}#catalog`;
    categoryLabel.textContent = product.categoryName || 'Sản phẩm';
    breadcrumb.append(home, document.createTextNode(' / '), categoryLabel, document.createTextNode(` / ${product.name}`));
    article.append(breadcrumb);

    const back = document.createElement('a'); back.className = 'back-link'; back.href = 'products.html#catalog'; back.textContent = '← Trở về danh sách sản phẩm';
    article.append(back);

    const layout = document.createElement('div'); layout.className = 'detail-layout';
    const gallery = document.createElement('div'); gallery.className = 'product-gallery';
    const imageWrap = document.createElement('div'); imageWrap.className = 'detail-image';
    const image = document.createElement('img'); image.width = 900; image.height = 900; image.dataset.galleryImage = '';
    const galleryLabel = document.createElement('span'); galleryLabel.className = 'gallery-label';
    imageWrap.append(image, galleryLabel); gallery.append(imageWrap);
    const imageThumbs = document.createElement('div'); imageThumbs.className = 'gallery-thumbnails product-image-thumbnails'; imageThumbs.setAttribute('aria-label', `Ảnh ${product.name}`);
    gallery.append(imageThumbs);
    const variantsWrap = document.createElement('div'); variantsWrap.className = 'gallery-thumbnails'; variantsWrap.setAttribute('aria-label', `Biến thể ${product.name}`);
    gallery.append(variantsWrap);
    const galleryNote = textElement('p', 'gallery-note', 'Ảnh và biến thể lấy từ dữ liệu sản phẩm.'); gallery.append(galleryNote);

    const info = document.createElement('section'); info.className = 'detail-info';
    info.setAttribute('aria-label', `Lựa chọn ${product.name}`);
    info.append(textElement('span', 'eyebrow', [product.categoryName, product.brandName].filter(Boolean).join(' · ')));
    const title = textElement('h1', '', product.name); info.append(title);
    info.append(textElement('p', 'full-name', product.shortDescription || product.name));
    const description = textElement('p', 'detail-tagline', product.description || product.shortDescription || '');
    info.append(description);
    const price = textElement('p', 'detail-price', ''); info.append(price);
    const availability = textElement('p', 'detail-price-note', ''); info.append(availability);

    const fieldset = document.createElement('fieldset'); fieldset.className = 'color-selector';
    const legend = document.createElement('legend'); legend.append(document.createTextNode('Biến thể: '));
    const selectedName = document.createElement('strong'); legend.append(selectedName); fieldset.append(legend);
    const options = document.createElement('div'); options.className = 'color-options'; fieldset.append(options); info.append(fieldset);

    const quantityWrap = document.createElement('div'); quantityWrap.className = 'purchase-row';
    quantityWrap.id = `purchase-${product.slug}`;
    quantityWrap.tabIndex = -1;
    const quantityLabelWrap = document.createElement('div');
    const quantityLabel = textElement('label', '', 'Số lượng');
    const quantity = document.createElement('input'); quantity.type = 'number'; quantity.value = '1'; quantity.min = '1'; quantity.max = '99'; quantity.step = '1'; quantity.required = true;
    quantity.id = `purchase-quantity-${product.slug}`;
    quantityLabel.htmlFor = quantity.id;
    quantity.setAttribute('aria-label', 'Số lượng thêm vào giỏ');
    const quantityControl = document.createElement('div'); quantityControl.className = 'quantity'; quantityControl.append(quantity);
    quantityLabelWrap.append(quantityLabel, quantityControl);
    const add = document.createElement('button'); add.className = 'btn primary'; add.type = 'button'; add.textContent = 'Thêm vào giỏ hàng';
    quantityWrap.append(quantityLabelWrap, add); info.append(quantityWrap);
    const cartStatus = textElement('p', 'cart-feedback', ''); cartStatus.dataset.cartStatus = ''; cartStatus.setAttribute('role', 'status'); cartStatus.setAttribute('aria-live', 'polite'); info.append(cartStatus);
    const setup = document.createElement('a'); setup.className = 'btn three-d'; setup.textContent = 'Thử sản phẩm trong 3D ↗'; info.append(setup);
    layout.append(gallery, info); article.append(layout);

    const details = document.createElement('div'); details.className = 'product-information';
    const specPanel = document.createElement('section'); specPanel.className = 'spec-panel';
    specPanel.id = `specs-${product.slug}`;
    specPanel.append(textElement('h2', '', 'Thông số kỹ thuật'));
    const specList = document.createElement('dl');
    for (const [name, value] of specificationRows(product.specifications)) {
      if (name == null || value == null || typeof value === 'object') continue;
      specList.append(textElement('dt', '', String(name)), textElement('dd', '', String(value)));
    }
    if (!specList.childElementCount) specList.append(textElement('dt', '', 'Thông số'), textElement('dd', '', 'Chưa có thông tin kỹ thuật.'));
    specPanel.append(specList); details.append(specPanel);
    article.append(details);

    const reviewSection = document.createElement('section'); reviewSection.className = 'api-review-panel';
    reviewSection.id = `reviews-${product.slug}`;
    reviewSection.append(textElement('h2', '', 'Đánh giá của khách hàng'));
    const reviewSummary = textElement('p', 'api-review-summary', 'Đang tải đánh giá…'); reviewSection.append(reviewSummary);
    const reviewStatus = textElement('p', 'api-review-status', ''); reviewStatus.setAttribute('role', 'status'); reviewStatus.setAttribute('aria-live', 'polite'); reviewSection.append(reviewStatus);
    const reviewGate = document.createElement('div'); reviewGate.className = 'api-review-gate'; reviewSection.append(reviewGate);
    const reviewList = document.createElement('div'); reviewList.className = 'api-review-list'; reviewSection.append(reviewList);
    const reviewForm = document.createElement('form'); reviewForm.className = 'api-review-form';
    reviewForm.hidden = true;
    const orderItemLabel = textElement('label', '', 'Đơn hàng đã nhận');
    const orderItem = document.createElement('select'); orderItem.name = 'orderItemId'; orderItem.required = true;
    orderItemLabel.append(orderItem); reviewForm.append(orderItemLabel);
    const ratingLabel = textElement('label', '', 'Số sao');
    const rating = document.createElement('select'); rating.name = 'rating'; rating.required = true;
    for (let value = 5; value >= 1; value--) rating.add(new Option(value + ' sao', String(value)));
    ratingLabel.append(rating);
    const reviewTitle = document.createElement('input'); reviewTitle.name = 'title'; reviewTitle.maxLength = 160; reviewTitle.placeholder = 'Tiêu đề (không bắt buộc)';
    const titleLabel = textElement('label', '', 'Tiêu đề'); titleLabel.append(reviewTitle);
    const comment = document.createElement('textarea'); comment.name = 'comment'; comment.rows = 3; comment.maxLength = 3000; comment.placeholder = 'Chia sẻ trải nghiệm của bạn';
    const commentLabel = textElement('label', '', 'Nhận xét'); commentLabel.append(comment);
    const reviewSubmit = document.createElement('button'); reviewSubmit.type = 'submit'; reviewSubmit.className = 'btn primary'; reviewSubmit.textContent = 'Gửi đánh giá';
    reviewForm.append(ratingLabel, titleLabel, commentLabel, reviewSubmit); reviewSection.append(reviewForm); article.append(reviewSection);
    appendRelatedProducts(article, product);

    const favoriteButton = document.createElement('button'); favoriteButton.type = 'button'; favoriteButton.className = 'favorite-toggle'; favoriteButton.textContent = '♡ Lưu yêu thích';
    const favoriteStatus = textElement('p', 'cart-feedback', ''); favoriteStatus.setAttribute('role', 'status'); favoriteStatus.setAttribute('aria-live', 'polite');
    info.insertBefore(favoriteButton, setup);
    info.insertBefore(favoriteStatus, setup);

    let selected = variants.find((variant) => variant.id === requestedVariantId) || variants[0];
    function choose(variant, updateUrl = true) {
      selected = variant;
      const source = variant.imageUrl || product.imageUrl || 'images/setup-3d-fallback.svg';
      image.src = source;
      image.alt = `${product.name} — ${variant.colorName}`;
      galleryLabel.textContent = `${product.brandName || 'Góc Desk'} · ${variant.colorName}`;
      selectedName.textContent = variant.colorName;
      price.textContent = catalog.money(Number(variant.effectivePrice));
      const stock = Number(variant.stockQuantity || 0);
      availability.textContent = stock > 0 ? `Còn ${stock} sản phẩm trong kho.` : 'Tạm hết hàng.';
      add.disabled = stock < 1;
      add.textContent = stock > 0 ? 'Thêm vào giỏ hàng' : 'Tạm hết hàng';
      variantsWrap.replaceChildren(); options.replaceChildren();
      const availableImages = Array.isArray(variant.images) && variant.images.length
        ? variant.images : (Array.isArray(product.images) ? product.images : []);
      imageThumbs.replaceChildren();
      for (const [index, itemImage] of availableImages.entries()) {
        const imageButton = document.createElement('button'); imageButton.type = 'button'; imageButton.className = 'gallery-thumb';
        imageButton.setAttribute('aria-pressed', String(itemImage.imageUrl === source && index === 0));
        const thumb = document.createElement('img'); thumb.src = catalog.safeImageUrl(itemImage.imageUrl); thumb.alt = itemImage.altText || `${product.name} · ảnh ${index + 1}`; thumb.width = 160; thumb.height = 160;
        imageButton.append(thumb);
        imageButton.addEventListener('click', () => {
          image.src = catalog.safeImageUrl(itemImage.imageUrl);
          image.alt = itemImage.altText || `${product.name} — ${variant.colorName}`;
          for (const sibling of imageThumbs.querySelectorAll('button')) sibling.setAttribute('aria-pressed', String(sibling === imageButton));
        });
        imageThumbs.append(imageButton);
      }
      for (const item of variants) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'gallery-thumb'; button.setAttribute('aria-pressed', String(item.id === variant.id));
        const thumb = document.createElement('img'); thumb.src = item.imageUrl || product.imageUrl || 'images/setup-3d-fallback.svg'; thumb.alt = item.colorName; thumb.width = 160; thumb.height = 160;
        button.append(thumb, document.createElement('span')); button.lastElementChild.textContent = item.colorName;
        button.addEventListener('click', () => choose(item)); variantsWrap.append(button);

        const colorButton = document.createElement('button'); colorButton.type = 'button'; colorButton.className = 'color-option'; colorButton.setAttribute('aria-pressed', String(item.id === variant.id));
        const swatch = document.createElement('i'); swatch.setAttribute('aria-hidden', 'true');
        if (/^#[0-9a-fA-F]{6}$/.test(item.colorHex || '')) swatch.style.setProperty('--swatch', item.colorHex);
        colorButton.append(swatch, document.createTextNode(item.colorName)); colorButton.addEventListener('click', () => choose(item)); options.append(colorButton);
      }
      setup.href = `setup-3d.html?product=${encodeURIComponent(product.slug)}&variantId=${encodeURIComponent(variant.id)}#setup-workspace`;
      if (updateUrl) {
        const url = new URL(window.location.href); url.searchParams.set('variantId', variant.id);
        try { window.history.replaceState(null, '', url); } catch (_) { /* Lựa chọn vẫn được áp dụng nếu history bị giới hạn. */ }
      }
    }
    add.addEventListener('click', async () => {
      if (!selected || !quantity.reportValidity()) return;
      try {
        if (globalThis.GocDeskMemberCart) {
          await globalThis.GocDeskMemberCart.add(product.slug, selected.id, Number(quantity.value));
        } else {
          globalThis.GocDeskCart.add(product.slug, selected.id, Number(quantity.value));
        }
        cartStatus.textContent = `Đã thêm ${quantity.value} × ${product.name} — ${selected.colorName} vào giỏ hàng.`;
        cartStatus.dataset.state = 'success';
      } catch (error) {
        cartStatus.textContent = error.message || 'Chưa thể lưu giỏ hàng. Vui lòng thử lại.';
        cartStatus.dataset.state = 'error';
      }
    });
    favoriteButton.addEventListener('click', async () => {
      favoriteButton.disabled = true;
      try {
        const member = await globalThis.GocDeskMemberCart?.getMember(true);
        if (member?.role !== 'member') {
          favoriteStatus.textContent = 'Đăng nhập tài khoản Member để lưu sản phẩm yêu thích.';
          favoriteStatus.dataset.state = 'error';
          return;
        }
        const response = await globalThis.GocDeskApi.request(`users/me/favorites/${encodeURIComponent(product.slug)}`, {
          method: favoriteButton.dataset.saved === 'true' ? 'DELETE' : 'POST',
        });
        const payload = await globalThis.GocDeskApi.json(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể cập nhật yêu thích.');
        favoriteButton.dataset.saved = favoriteButton.dataset.saved === 'true' ? 'false' : 'true';
        favoriteButton.textContent = favoriteButton.dataset.saved === 'true' ? '♥ Đã lưu yêu thích' : '♡ Lưu yêu thích';
        favoriteStatus.textContent = favoriteButton.dataset.saved === 'true' ? 'Đã thêm vào danh sách yêu thích.' : 'Đã bỏ khỏi danh sách yêu thích.';
        favoriteStatus.dataset.state = 'success';
      } catch (error) {
        favoriteStatus.textContent = error.message || 'Không thể cập nhật yêu thích.';
        favoriteStatus.dataset.state = 'error';
      } finally { favoriteButton.disabled = false; }
    });
    reviewForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!reviewForm.reportValidity()) return;
      reviewSubmit.disabled = true;
      try {
        const member = await globalThis.GocDeskMemberCart?.getMember(true);
        if (member?.role !== 'member') throw new Error('Đăng nhập tài khoản Member để gửi đánh giá.');
        const response = await globalThis.GocDeskApi.request(`products/${encodeURIComponent(product.slug)}/reviews`, {
          method: 'POST', body: JSON.stringify({ orderItemId: orderItem.value, rating: Number(rating.value), title: reviewTitle.value.trim(), comment: comment.value.trim() }),
        });
        const payload = await globalThis.GocDeskApi.json(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể gửi đánh giá.');
        reviewForm.reset(); reviewForm.hidden = true;
        reviewStatus.textContent = `Đã gửi đánh giá. ${payload.data?.review?.bonusPoints ? `Sau khi được duyệt, bạn sẽ nhận ${payload.data.review.bonusPoints} điểm.` : ''} Nội dung sẽ xuất hiện sau khi được duyệt.`;
        reviewStatus.dataset.state = 'success';
        loadReviewEligibility();
      } catch (error) { reviewStatus.textContent = error.message || 'Không thể gửi đánh giá.'; reviewStatus.dataset.state = 'error'; }
      finally { reviewSubmit.disabled = false; }
    });
    async function loadReviews() {
      try {
        const response = await globalThis.GocDeskApi.request(`products/${encodeURIComponent(product.slug)}/reviews`, { cache: 'no-store' });
        const payload = await globalThis.GocDeskApi.json(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể tải đánh giá.');
        const data = payload.data || {};
        reviewSummary.textContent = data.count ? `${Number(data.averageRating).toFixed(1)} / 5 · ${data.count} đánh giá đã duyệt` : 'Chưa có đánh giá được duyệt.';
        reviewList.replaceChildren();
        for (const review of data.reviews || []) {
          const card = document.createElement('article'); card.className = 'api-review-card';
          card.append(textElement('strong', '', `${review.rating} / 5 sao${review.title ? ' · ' + review.title : ''}`));
          if (review.comment) card.append(textElement('p', '', review.comment));
          card.append(textElement('small', '', '✓ Đã mua hàng · ' + new Date(review.createdAt).toLocaleDateString('vi-VN')));
          if (review.adminResponse) card.append(textElement('p', 'api-review-response', 'Góc Desk: ' + review.adminResponse));
          reviewList.append(card);
        }
      } catch (error) { reviewSummary.textContent = error.message || 'Không thể tải đánh giá.'; }
    }
    async function loadReviewEligibility() {
      reviewForm.hidden = true;
      reviewGate.replaceChildren();
      try {
        const member = await globalThis.GocDeskMemberCart?.getMember(true);
        if (member?.role !== 'member') {
          reviewGate.append(textElement('p', '', 'Bạn cần đăng nhập tài khoản thành viên và mua, nhận sản phẩm trước khi đánh giá.'));
          const login = document.createElement('a'); login.className = 'btn';
          login.href = `account.html?next=review&productSlug=${encodeURIComponent(product.slug)}`;
          login.textContent = 'Đăng nhập để kiểm tra quyền đánh giá'; reviewGate.append(login);
          return;
        }
        const response = await globalThis.GocDeskApi.request(`users/me/reviews/${encodeURIComponent(product.slug)}`, { cache: 'no-store' });
        const payload = await globalThis.GocDeskApi.json(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể kiểm tra điều kiện đánh giá.');
        const eligibility = payload.data || {};
        if (eligibility.review?.moderationStatus === 'approved') {
          reviewStatus.textContent = 'Bạn đã gửi đánh giá cho sản phẩm này. Cảm ơn bạn đã chia sẻ trải nghiệm.';
          return;
        }
        if (eligibility.review?.moderationStatus === 'pending') {
          reviewStatus.textContent = 'Đánh giá của bạn đang chờ nhân viên duyệt.';
          return;
        }
        if (!eligibility.eligible) {
          reviewGate.append(textElement('p', '', `Hãy mua và nhận sản phẩm để mở quyền đánh giá${eligibility.bonusPoints ? `; đánh giá được duyệt sẽ nhận ${eligibility.bonusPoints} điểm thành viên` : ''}.`));
          const purchaseLink = document.createElement('button'); purchaseLink.type = 'button'; purchaseLink.className = 'btn';
          purchaseLink.textContent = 'Chọn sản phẩm để mua';
          purchaseLink.addEventListener('click', () => document.getElementById(`purchase-${product.slug}`)?.focus());
          reviewGate.append(purchaseLink);
          return;
        }
        orderItem.replaceChildren();
        for (const item of eligibility.orderItems || []) {
          const option = document.createElement('option'); option.value = String(item.id);
          option.textContent = [item.productName, item.colorName, item.sku].filter(Boolean).join(' · ');
          orderItem.append(option);
        }
        const requestedOrderItem = new URLSearchParams(window.location.search).get('orderItemId');
        if (requestedOrderItem && (eligibility.orderItems || []).some((item) => String(item.id) === requestedOrderItem)) orderItem.value = requestedOrderItem;
        if (eligibility.review?.moderationStatus === 'rejected') {
          reviewStatus.textContent = `Đánh giá trước chưa được duyệt: ${eligibility.review.rejectionReason || 'vui lòng cập nhật nội dung rồi gửi lại.'}`;
          reviewStatus.dataset.state = 'error';
        } else {
          reviewGate.append(textElement('p', '', `Chia sẻ trải nghiệm sau khi nhận hàng${eligibility.bonusPoints ? ` và nhận ${eligibility.bonusPoints} điểm khi được duyệt` : ''}. Mỗi thành viên chỉ được đánh giá sản phẩm một lần.`));
        }
        reviewForm.hidden = false;
      } catch (error) {
        reviewGate.replaceChildren(textElement('p', '', error.message || 'Không thể kiểm tra điều kiện đánh giá.'));
      }
    }
    choose(selected, false);
    root.replaceChildren(article);
    loadReviews();
    loadReviewEligibility();
    globalThis.GocDeskMemberCart?.getMember().then(async (member) => {
      if (member?.role !== 'member') return;
      try {
        const response = await globalThis.GocDeskApi.request('users/me/favorites', { cache: 'no-store' });
        const payload = await globalThis.GocDeskApi.json(response);
        if (response.ok && payload.data?.favorites?.some((item) => item.slug === product.slug)) {
          favoriteButton.dataset.saved = 'true'; favoriteButton.textContent = '♥ Đã lưu yêu thích';
        }
      } catch (_) { /* Product detail and cart remain usable if account extras are unavailable. */ }
      try {
        await globalThis.GocDeskApi.request(`products/${encodeURIComponent(product.slug)}/view`, {
          method: 'POST', body: JSON.stringify({ variantId: selected.id }),
        });
      } catch (_) { /* The detail page remains usable if history logging is unavailable. */ }
    }).catch(() => {});
    if (legacyDetails) legacyDetails.hidden = true;
    if (window.location.hash === `#${encodeURIComponent(product.slug)}`) article.scrollIntoView?.({ block: 'start' });
    if (new URLSearchParams(window.location.search).has('orderItemId')) {
      window.setTimeout(() => reviewSection.scrollIntoView?.({ block: 'start' }), 0);
    }
    document.title = `${product.name} | Góc Desk`;
  }

  let requestVersion = 0;
  let scheduledHref = '';
  async function loadLocation(href, version) {
    root.hidden = false;
    root.setAttribute('role', 'status');
    root.textContent = 'Đang tải thông tin sản phẩm…';
    if (legacyDetails) legacyDetails.hidden = true;
    await (catalog.ready || Promise.resolve());
    if (version !== requestVersion) return;
    if (!catalog.apiAvailable) {
      showMessage(catalog.apiError || 'Không thể tải dữ liệu cửa hàng. Hãy thử tải lại trang.');
      return;
    }
    const url = new URL(href);
    let slug = '';
    try { slug = decodeURIComponent(url.hash.slice(1)); } catch { /* URL hash is invalid. */ }
    if (!slug) {
      showMessage('Chọn một sản phẩm từ danh mục để xem chi tiết.');
      return;
    }
    try {
      const response = await globalThis.GocDeskApi.request(`products/${encodeURIComponent(slug)}`, { cache: 'no-store' });
      const payload = await globalThis.GocDeskApi.json(response);
      if (version !== requestVersion) return;
      if (!response.ok || !payload.data) throw new Error(payload.message || 'Không tìm thấy sản phẩm.');
      const product = {
        ...payload.data,
        name: catalog.decodeText(payload.data.name),
        shortDescription: catalog.decodeText(payload.data.shortDescription || ''),
        description: catalog.decodeText(payload.data.description || ''),
        brandName: catalog.decodeText(payload.data.brandName || ''),
        categoryName: catalog.decodeText(payload.data.categoryName || ''),
        id: slug,
        backendId: String(payload.data.id),
        slug,
        imageUrl: catalog.safeImageUrl(payload.data.images?.find((item) => item.isPrimary)?.imageUrl || payload.data.images?.[0]?.imageUrl || payload.data.imageUrl),
        images: (payload.data.images || []).map((item) => ({ ...item, imageUrl: catalog.safeImageUrl(item.imageUrl) })),
        categorySlug: catalog.products.find((item) => item.id === slug)?.category || '',
      };
      const variants = (payload.data.variants || []).map((variant) => ({
        ...variant, id: String(variant.id), colorName: catalog.decodeText(variant.colorName || ''),
        imageUrl: catalog.safeImageUrl(variant.imageUrl || product.imageUrl),
        images: (variant.images || []).map((item) => ({ ...item, imageUrl: catalog.safeImageUrl(item.imageUrl) })),
      }));
      if (!variants.length) throw new Error('Sản phẩm hiện chưa có biến thể đang bán.');
      product.categoryName ||= catalog.categories.find((category) => category.id === product.categorySlug)?.name || '';
      const entry = catalog.products.find((item) => item.id === slug);
      if (entry) Object.assign(entry, product, { colors: variants.map((variant) => ({ ...variant, name: variant.colorName, hex: variant.colorHex || '#a9a39a', image: variant.imageUrl || entry.image, price: Number(variant.effectivePrice), stockQuantity: Number(variant.stockQuantity), generated: false })) });
      render(product, variants, url.searchParams.get('variantId'));
    } catch (error) {
      if (version === requestVersion) showMessage(error.message || 'Không thể tải thông tin sản phẩm. Hãy thử lại sau.');
    }
  }

  function scheduleLocationLoad() {
    const href = window.location.href;
    if (href === scheduledHref) return;
    scheduledHref = href;
    const version = ++requestVersion;
    void loadLocation(href, version);
  }

  window.addEventListener('hashchange', scheduleLocationLoad);
  window.addEventListener('popstate', scheduleLocationLoad);
  scheduleLocationLoad();
})(globalThis.GocDeskCatalog);
