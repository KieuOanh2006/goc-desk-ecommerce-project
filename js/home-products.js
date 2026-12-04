(async function (catalog) {
  const categories = document.getElementById('home-categories');
  const grid = document.getElementById('home-products');
  const featuredHeading = document.getElementById('bestsellers-title');
  const featuredEyebrow = document.querySelector?.('#bestsellers .section-header .section-eyebrow');
  if (featuredHeading) featuredHeading.textContent = 'Sản phẩm trong danh mục';
  if (featuredEyebrow) featuredEyebrow.textContent = 'Khám phá danh mục';
  await (catalog.ready || Promise.resolve());
  if (!catalog.apiAvailable) {
    for (const target of [categories, grid]) {
      if (!target) continue;
      const note = document.createElement('p');
      note.className = 'catalog-status';
      note.setAttribute('role', 'status');
      note.textContent = catalog.apiError || 'Không thể tải dữ liệu cửa hàng. Hãy thử tải lại trang.';
      target.replaceChildren(note);
    }
    for (const banner of document.querySelectorAll('[data-featured-product]')) banner.replaceChildren();
    return;
  }
  if (categories) categories.innerHTML = catalog.categories.map(catalog.categoryCard).join('');
  if (grid) {
    grid.innerHTML = catalog.products.slice(0, 8).map(catalog.homeCard).join('');
    globalThis.GocDeskCartButtons.mount(grid);
  }
  for (const banner of document.querySelectorAll('[data-featured-product]')) {
    const product = catalog.products.find((item) => item.id === banner.dataset.featuredProduct);
    if (product) banner.innerHTML = catalog.featuredCard(product, banner.dataset.featuredColor);
    else banner.replaceChildren();
  }
  const recommendationSection = document.getElementById('personalized-recommendations');
  const recommendationGrid = document.getElementById('recommendation-products');
  if (!recommendationSection || !recommendationGrid || !globalThis.GocDeskApi) return;
  try {
    let member = null;
    try { member = await globalThis.GocDeskMemberCart?.getMember(true); } catch (_) { /* Guest recommendations remain available. */ }
    const endpoint = member?.role === 'member' ? 'users/me/recommendations?limit=6' : 'recommendations?limit=6';
    let response = await globalThis.GocDeskApi.request(endpoint, { cache: 'no-store' });
    if (response.status === 401 || response.status === 403) response = await globalThis.GocDeskApi.request('recommendations?limit=6', { cache: 'no-store' });
    const payload = await globalThis.GocDeskApi.json(response);
    if (!response.ok || !Array.isArray(payload.data?.products) || !payload.data.products.length) return;
    const fragment = document.createDocumentFragment();
    for (const product of payload.data.products) {
      const card = document.createElement('article'); card.className = 'arrival-card';
      const link = document.createElement('a'); link.className = 'arrival-image'; link.href = `product-detail.html#${encodeURIComponent(product.slug)}`;
      const image = document.createElement('img'); image.src = catalog.safeImageUrl(product.imageUrl); image.alt = product.name; image.width = 600; image.height = 600; image.loading = 'lazy'; image.decoding = 'async';
      link.append(image);
      const type = document.createElement('p'); type.className = 'arrival-type'; type.textContent = product.reason || product.categoryName || 'Gợi ý cho bạn';
      const heading = document.createElement('h3'); const title = document.createElement('a'); title.href = link.href; title.textContent = product.name; heading.append(title);
      const description = document.createElement('p'); description.className = 'text-light-desc'; description.textContent = product.shortDescription || '';
      const price = document.createElement('p'); price.className = 'arrival-price'; price.textContent = catalog.money(Number(product.effectivePrice || 0));
      card.append(link, type, heading, description, price); fragment.append(card);
    }
    recommendationGrid.replaceChildren(fragment);
    recommendationSection.hidden = false;
    if (!payload.data.personalized) document.getElementById('recommendations-note').textContent = 'Gợi ý theo danh mục, nhu cầu và sản phẩm đang có hàng.';
  } catch (_) {
    recommendationSection.hidden = true;
  }
})(globalThis.GocDeskCatalog);
