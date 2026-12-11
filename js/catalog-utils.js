(function (catalog) {
  'use strict';
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
  const normalize = (value) => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
  const money = (value) => new Intl.NumberFormat('vi-VN').format(value) + ' ₫';
  const categoryName = (id) => catalog.categories.find((category) => category.id === id)?.name || '';
  const productUrl = (product, color) => 'product-detail.html' + (color ? '?variantId=' + encodeURIComponent(color) : '') + '#' + encodeURIComponent(product.id);
  const setupUrl = (product, color) => 'setup-3d.html?product=' + encodeURIComponent(product.id) + '&color=' + encodeURIComponent(color || product.colors[0]?.id || '') + '&variantId=' + encodeURIComponent(color || product.colors[0]?.id || '') + '#setup-workspace';

  function filterProducts(criteria = {}, items = catalog.products) {
    const selected = (values, value) => !values?.length || values.includes(value);
    const priceMatches = (value) => !criteria.price || criteria.price === 'all'
      || criteria.price === 'under300' && value < 300000
      || criteria.price === '300to700' && value >= 300000 && value <= 700000
      || criteria.price === 'over700' && value > 700000;
    const terms = normalize(criteria.q || '').trim().split(/\s+/).filter(Boolean);
    const result = items.flatMap((product) => {
      const searchable = normalize([product.name, product.fullName, product.description, product.brandName || product.brand, categoryName(product.category)].join(' '));
      const matchingVariants = (product.colors?.length ? product.colors : [{ price: product.price }])
        .filter((color) => (!criteria.colors?.length || criteria.colors.includes(color.id) || criteria.colors.includes(color.name))
          && priceMatches(Number(color.effectivePrice ?? color.price ?? product.price)));
      if (!terms.every((term) => searchable.includes(term))
        || !selected(criteria.categories, product.category)
        || !selected(criteria.brands, product.brandSlug || product.brand)
        || (criteria.uses?.length && !product.uses.some((use) => criteria.uses.includes(use)))
        || matchingVariants.length === 0) return [];
      const displayPrice = Math.min(...matchingVariants.map((color) => Number(color.effectivePrice ?? color.price ?? product.price)));
      return [{ ...product, displayPrice }];
    });
    if (criteria.sort === 'price-asc') result.sort((a, b) => a.displayPrice - b.displayPrice);
    if (criteria.sort === 'price-desc') result.sort((a, b) => b.displayPrice - a.displayPrice);
    if (criteria.sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    return result;
  }

  function card(product) {
    return `<article class="product-card" id="card-${escapeHtml(product.id)}"><a class="card-link" href="${escapeHtml(productUrl(product))}">
      <div class="card-image"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.fullName)}" width="600" height="600" loading="lazy"><span class="card-arrow" aria-hidden="true">↗</span></div>
      <div class="card-copy"><span class="eyebrow">${escapeHtml(categoryName(product.category))} · ${escapeHtml(product.brandName || product.brand || '')}</span><h3>${escapeHtml(product.name)}</h3>
      <p class="card-description">${escapeHtml(product.description)}</p><p class="price">${money(product.displayPrice ?? product.price)}</p>
      <span class="variant">${product.colors.length ? `${product.colors.length} màu để khám phá` : 'Chưa có biến thể đang bán'}</span><span class="card-swatches" aria-hidden="true">${product.colors.map((color) => `<i style="--swatch:${escapeHtml(color.hex)}"></i>`).join('')}</span><span data-cart-product="${escapeHtml(product.id)}"></span></div></a></article>`;
  }

  function homeCard(product) {
    return `<article class="arrival-card"><a href="${escapeHtml(productUrl(product))}" class="arrival-image"><img src="${escapeHtml(product.image)}" width="600" height="600" alt="${escapeHtml(product.fullName)}" loading="lazy" decoding="async"><span class="product-badge">${product.colors.length} màu</span></a>
      <p class="arrival-type">${escapeHtml(categoryName(product.category))}</p><h3><a href="${escapeHtml(productUrl(product))}">${escapeHtml(product.name)}</a></h3><p class="arrival-price">${money(product.price)}</p><span data-cart-product="${escapeHtml(product.id)}"></span></article>`;
  }
  const categoryUrl = (category) => 'products.html?category=' + encodeURIComponent(category.id) + '#catalog';

  function categoryCard(category) {
    const product = catalog.products.find((product) => product.category === category.id);
    if (!product) return '';
    return `<a href="${categoryUrl(category)}" class="category-tile">
      <div class="category-image"><img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.fullName)}" width="600" height="600" loading="lazy" decoding="async"></div>
      <h3>${escapeHtml(category.name)} <span aria-hidden="true">↗</span></h3></a>`;
  }

  function featuredCard(product, colorId) {
    const color = product.colors.find((color) => color.id === colorId) || product.colors[0];
    const url = productUrl(product, color.id);
    return `<a class="bestseller-image" href="${url}"><img class="bestseller-photo" src="${escapeHtml(color.image)}" alt="${escapeHtml(product.name + ' — ' + color.name)}" width="600" height="600" loading="lazy" decoding="async"></a>
      <div class="bestseller-copy"><p class="section-eyebrow">${escapeHtml(categoryName(product.category) + ' · ' + color.name)}</p><h3><a href="${url}">${escapeHtml(product.name)}</a></h3><p>${escapeHtml(product.description)}. Chọn mảnh ghép phù hợp với góc riêng của bạn.</p><a href="${url}" class="btn btn-primary">Khám phá sản phẩm <span aria-hidden="true">↗</span></a><p class="bestseller-variant-note">${color.generated ? 'Phối màu minh họa thiết kế' : 'Ảnh sản phẩm gốc'}</p></div>`;
  }
  Object.assign(catalog, { escapeHtml, normalize, money, categoryName, productUrl, setupUrl, filterProducts, card, homeCard, categoryUrl, categoryCard, featuredCard });
})(globalThis.GocDeskCatalog);
