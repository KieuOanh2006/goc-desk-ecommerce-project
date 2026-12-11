(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const productRows = byId('product-rows');
  const categoryRows = byId('category-rows');
  const editor = byId('product-editor');
  const productForm = byId('product-form');
  const variantForm = byId('add-variant-form');
  const createVariantFields = byId('variant-create-fields');
  const status = byId('product-status');
  const exportButton = byId('product-export');
  const imageUploadForm = byId('product-image-upload');
  const imageList = byId('product-image-list');
  const state = { products: [], categories: [], brands: [], useCases: [], visibleProducts: [], view: 'products', query: '', status: '', categorySlug: '', stock: '', sort: 'name', editingId: '', images: [] };

  function announce(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  async function request(path, options) {
    const response = await window.GocDeskApi.request(path, options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok || payload.success === false) throw new Error(payload.message || 'Không thể hoàn tất thao tác.');
    return payload;
  }

  function money(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? new Intl.NumberFormat('vi-VN').format(amount) + ' ₫' : '—';
  }

  function addText(parent, tag, text, className = '') {
    const element = document.createElement(tag);
    element.textContent = String(text ?? '');
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  function slugify(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '').slice(0, 200);
  }

  function parseSpecifications(value) {
    if (typeof value === 'string') {
      try { value = JSON.parse(value); } catch { value = []; }
    }
    return Array.isArray(value) ? value.filter((row) => Array.isArray(row) && row.length >= 2) : [];
  }

  function specificationsText(value) {
    return parseSpecifications(value).map(([name, content]) => `${name} | ${content}`).join('\n');
  }

  function readSpecifications(value) {
    return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const separator = line.indexOf('|');
      if (separator < 1 || !line.slice(separator + 1).trim()) throw new Error('Mỗi thông số cần có dạng “Tên | Giá trị”.');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    });
  }

  function readSaleFields(form) {
    return {
      salePrice: form.elements.salePrice.value.trim() ? Number(form.elements.salePrice.value) : null,
      saleStartsAt: form.elements.saleStartsAt.value || null,
      saleEndsAt: form.elements.saleEndsAt.value || null,
    };
  }

  function priceFor(product) {
    const now = Date.now();
    const prices = product.variants.map((variant) => {
      const start = variant.saleStartsAt ? new Date(variant.saleStartsAt).getTime() : -Infinity;
      const end = variant.saleEndsAt ? new Date(variant.saleEndsAt).getTime() : Infinity;
      const hasSale = variant.salePrice !== null && variant.salePrice !== undefined;
      const validWindow = (!variant.saleStartsAt || Number.isFinite(start))
        && (!variant.saleEndsAt || Number.isFinite(end));
      const withinSaleWindow = hasSale && validWindow && start <= now && end >= now;
      return Number(withinSaleWindow ? variant.salePrice : variant.price);
    }).filter(Number.isFinite);
    return prices.length ? Math.min(...prices) : null;
  }

  function stockFor(product) {
    return product.variants.reduce((total, variant) => total + Number(variant.stockQuantity || 0), 0);
  }

  function renderKpis() {
    const items = [
      ['Sản phẩm', state.products.length],
      ['Đang bán', state.products.filter((product) => product.status === 'active').length],
      ['Đang ẩn', state.products.filter((product) => product.status !== 'active').length],
      ['Hết hàng', state.products.filter((product) => stockFor(product) === 0).length],
    ];
    const root = byId('product-kpis');
    root.replaceChildren();
    for (const [label, value] of items) {
      const card = document.createElement('article');
      card.className = 'product-kpi';
      addText(card, 'span', label);
      addText(card, 'strong', new Intl.NumberFormat('vi-VN').format(value));
      root.append(card);
    }
  }

  function renderProducts() {
    renderKpis();
    productRows.replaceChildren();
    const query = state.query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi');
    const visible = state.products.filter((product) => {
      const searchText = [product.name, product.slug, product.categoryName, ...product.variants.map((item) => item.sku)]
        .join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi');
      const stock = stockFor(product);
      return (!query || searchText.includes(query)) && (!state.status || product.status === state.status)
        && (!state.categorySlug || product.categorySlug === state.categorySlug)
        && (!state.stock || (state.stock === 'zero' ? stock === 0 : stock > 0));
    }).sort((a, b) => {
      if (state.sort === 'price-asc') return (priceFor(a) ?? Infinity) - (priceFor(b) ?? Infinity) || a.name.localeCompare(b.name, 'vi');
      if (state.sort === 'price-desc') return (priceFor(b) ?? -Infinity) - (priceFor(a) ?? -Infinity) || a.name.localeCompare(b.name, 'vi');
      if (state.sort === 'stock-asc') return stockFor(a) - stockFor(b) || a.name.localeCompare(b.name, 'vi');
      if (state.sort === 'stock-desc') return stockFor(b) - stockFor(a) || a.name.localeCompare(b.name, 'vi');
      return a.name.localeCompare(b.name, 'vi');
    });
    state.visibleProducts = visible;

    for (const product of visible) {
      const row = document.createElement('tr');
      const nameCell = document.createElement('td');
      addText(nameCell, 'span', product.name, 'product-row-name');
      addText(nameCell, 'small', `${product.slug} · ${product.variants.length} biến thể`, 'product-row-sub');
      const category = state.categories.find((item) => item.slug === product.categorySlug);
      const categoryCellElement = document.createElement('td');
      categoryCellElement.textContent = category?.name || product.categoryName || 'Chưa phân loại';
      const priceCell = document.createElement('td');
      priceCell.textContent = priceFor(product) === null ? '—' : money(priceFor(product));
      const stockCell = document.createElement('td');
      stockCell.textContent = new Intl.NumberFormat('vi-VN').format(stockFor(product));
      const statusCell = document.createElement('td');
      addText(statusCell, 'span', product.status === 'active' ? 'Đang bán' : 'Đang ẩn', `product-status-pill${product.status === 'active' ? '' : ' is-hidden'}`);
      const actionsCell = document.createElement('td');
      const actions = document.createElement('div');
      actions.className = 'product-row-actions';
      const edit = document.createElement('button');
      edit.type = 'button'; edit.textContent = 'Chỉnh sửa'; edit.dataset.action = 'edit'; edit.dataset.id = product.id;
      const visibility = document.createElement('button');
      visibility.type = 'button'; visibility.textContent = product.status === 'active' ? 'Ẩn sản phẩm' : 'Hiển thị';
      visibility.dataset.action = 'visibility'; visibility.dataset.id = product.id;
      actions.append(edit, visibility);
      actionsCell.append(actions);
      row.append(nameCell, categoryCellElement, priceCell, stockCell, statusCell, actionsCell);
      productRows.append(row);
    }

    if (!visible.length) {
      const row = document.createElement('tr');
      const cell = addText(row, 'td', state.products.length ? 'Không có sản phẩm khớp bộ lọc.' : 'Chưa có sản phẩm trong database.', 'product-empty');
      cell.colSpan = 6;
      productRows.append(row);
    }
  }

  function renderCategories() {
    const select = productForm.elements.categorySlug;
    const selected = select.value;
    select.replaceChildren(new Option('Chọn danh mục', ''));
    for (const category of state.categories) {
      select.add(new Option(category.status === 'active' ? category.name : `${category.name} · đang ẩn`, category.slug));
    }
    if (state.categories.some((item) => item.slug === selected)) select.value = selected;

    const categoryFilter = byId('product-category-filter');
    if (categoryFilter) {
      const currentFilter = state.categorySlug;
      categoryFilter.replaceChildren(new Option('Tất cả danh mục', ''));
      for (const category of state.categories) categoryFilter.add(new Option(category.name, category.slug));
      if (state.categories.some((item) => item.slug === currentFilter)) categoryFilter.value = currentFilter;
    }

    categoryRows.replaceChildren();
    for (const category of state.categories) {
      const row = document.createElement('tr');
      addText(row, 'td', category.name);
      addText(row, 'td', category.slug);
      const stateCell = document.createElement('td');
      addText(stateCell, 'span', category.status === 'active' ? 'Đang dùng' : 'Đang ẩn', `product-status-pill${category.status === 'active' ? '' : ' is-hidden'}`);
      const actionsCell = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = category.status === 'active' ? 'Ẩn danh mục' : 'Hiển thị';
      button.dataset.action = 'category-visibility';
      button.dataset.id = category.id;
      actionsCell.append(button);
      row.append(stateCell, actionsCell);
      categoryRows.append(row);
    }
    if (!state.categories.length) {
      const row = document.createElement('tr');
      const cell = addText(row, 'td', 'Chưa có danh mục trong database.');
      cell.colSpan = 4;
      row.append(cell);
      categoryRows.append(row);
    }
  }

  function renderCatalogClassifications() {
    const brandSelect = productForm.elements.brandSlug;
    const selectedBrand = brandSelect.value;
    brandSelect.replaceChildren(new Option('Không gắn thương hiệu', ''));
    for (const brand of state.brands) brandSelect.add(new Option(brand.name, brand.slug));
    if (state.brands.some((item) => item.slug === selectedBrand)) brandSelect.value = selectedBrand;

    const useCaseSelect = productForm.elements.useCaseSlugs;
    const selectedUseCases = new Set(Array.from(useCaseSelect.selectedOptions, (item) => item.value));
    useCaseSelect.replaceChildren(...state.useCases.map((item) => {
      const option = new Option(item.name, item.slug);
      option.selected = selectedUseCases.has(item.slug);
      return option;
    }));
  }

  function renderVariants(product) {
    const root = byId('variant-rows');
    root.replaceChildren();
    for (const variant of product.variants) {
      const row = document.createElement('form');
      row.className = 'variant-row';
      row.dataset.variantId = variant.id;
      const skuLabel = document.createElement('label'); skuLabel.textContent = 'SKU';
      const skuInput = document.createElement('input'); skuInput.name = 'sku'; skuInput.maxLength = 80; skuInput.required = true; skuInput.value = variant.sku;
      skuLabel.append(skuInput);
      const colorLabel = document.createElement('label'); colorLabel.textContent = 'Màu sắc';
      const colorInput = document.createElement('input'); colorInput.name = 'colorName'; colorInput.maxLength = 60; colorInput.required = true; colorInput.value = variant.colorName;
      colorLabel.append(colorInput);
      const colorHexLabel = document.createElement('label'); colorHexLabel.textContent = 'Mã màu';
      const colorHexInput = document.createElement('input'); colorHexInput.name = 'colorHex'; colorHexInput.type = 'color'; colorHexInput.value = /^#[0-9a-f]{6}$/i.test(variant.colorHex || '') ? variant.colorHex : '#a9a39a';
      colorHexLabel.append(colorHexInput);
      const price = document.createElement('label');
      price.textContent = 'Giá bán';
      const priceInput = document.createElement('input');
      priceInput.name = 'price'; priceInput.type = 'number'; priceInput.min = '0'; priceInput.step = '1'; priceInput.required = true; priceInput.value = Number(variant.price);
      price.append(priceInput);
      const salePrice = document.createElement('label');
      salePrice.textContent = 'Giá ưu đãi';
      const salePriceInput = document.createElement('input');
      salePriceInput.name = 'salePrice'; salePriceInput.type = 'number'; salePriceInput.min = '0'; salePriceInput.step = '1';
      salePriceInput.value = variant.salePrice == null ? '' : Number(variant.salePrice);
      salePrice.append(salePriceInput);
      const saleStartsAt = document.createElement('label');
      saleStartsAt.textContent = 'Bắt đầu ưu đãi';
      const saleStartsAtInput = document.createElement('input');
      saleStartsAtInput.name = 'saleStartsAt'; saleStartsAtInput.type = 'datetime-local'; saleStartsAtInput.value = variant.saleStartsAt || '';
      saleStartsAt.append(saleStartsAtInput);
      const saleEndsAt = document.createElement('label');
      saleEndsAt.textContent = 'Kết thúc ưu đãi';
      const saleEndsAtInput = document.createElement('input');
      saleEndsAtInput.name = 'saleEndsAt'; saleEndsAtInput.type = 'datetime-local'; saleEndsAtInput.value = variant.saleEndsAt || '';
      saleEndsAt.append(saleEndsAtInput);
      const stock = document.createElement('label');
      stock.textContent = 'Tồn kho';
      const stockInput = document.createElement('input');
      stockInput.name = 'stockQuantity'; stockInput.type = 'number'; stockInput.min = '0'; stockInput.step = '1'; stockInput.required = true; stockInput.value = Number(variant.stockQuantity);
      stock.append(stockInput);
      const stockReason = document.createElement('label');
      stockReason.textContent = 'Lý do thay đổi tồn kho';
      const stockReasonInput = document.createElement('input');
      stockReasonInput.name = 'stockChangeReason'; stockReasonInput.maxLength = 500; stockReasonInput.placeholder = 'Bắt buộc nếu đổi số lượng';
      stockReason.append(stockReasonInput);
      const statusText = document.createElement('span');
      statusText.textContent = variant.status === 'active' ? 'Đang bán' : 'Ngừng bán';
      const variantImage = document.createElement('label');
      variantImage.textContent = 'Ảnh biến thể (để trống giữ ảnh hiện tại)';
      const variantImageInput = document.createElement('input');
      variantImageInput.name = 'imageUrl'; variantImageInput.maxLength = 1000; variantImageInput.value = variant.imageUrl || '';
      variantImage.append(variantImageInput);
      const save = document.createElement('button');
      save.type = 'submit'; save.textContent = 'Lưu';
      row.append(skuLabel, colorLabel, colorHexLabel, price, salePrice, saleStartsAt, saleEndsAt, stock, stockReason, variantImage, statusText, save);
      row.addEventListener('submit', async (event) => {
        event.preventDefault();
        const nextStock = Number(stockInput.value);
        if (nextStock !== Number(variant.stockQuantity) && stockReasonInput.value.trim().length < 3) {
          stockReasonInput.setCustomValidity('Nhập lý do thay đổi tồn kho (ít nhất 3 ký tự).');
          stockReasonInput.reportValidity();
          stockReasonInput.addEventListener('input', () => stockReasonInput.setCustomValidity(''), { once: true });
          return;
        }
        try {
          await request(`admin/products/${encodeURIComponent(product.id)}/variants/${encodeURIComponent(variant.id)}`, {
            method: 'PATCH', body: JSON.stringify({
              sku: skuInput.value.trim(), colorName: colorInput.value.trim(), colorHex: colorHexInput.value,
              price: Number(priceInput.value), stockQuantity: nextStock,
              ...(nextStock !== Number(variant.stockQuantity) ? { stockChangeReason: stockReasonInput.value.trim() } : {}),
              salePrice: salePriceInput.value.trim() ? Number(salePriceInput.value) : null,
              saleStartsAt: saleStartsAtInput.value || null, saleEndsAt: saleEndsAtInput.value || null,
            }),
          });
          const imageUrl = variantImageInput.value.trim();
          if (imageUrl && imageUrl !== (variant.imageUrl || '')) {
            await request(`admin/products/${encodeURIComponent(product.id)}/image`, {
              method: 'PUT', body: JSON.stringify({ variantId: variant.id, imageUrl }),
            });
          }
          await load({ keepEditor: true });
          announce('Đã lưu SKU, màu sắc, giá, ưu đãi, tồn kho và ảnh biến thể.');
        } catch (error) { announce(error.message, true); }
      });
      root.append(row);
    }
  }

  function renderImageGallery(product) {
    if (!imageList) return;
    imageList.replaceChildren();
    const select = byId('product-image-variant');
    select.replaceChildren(new Option('Ảnh chung', ''));
    for (const variant of product.variants) select.add(new Option(`${variant.sku} · ${variant.colorName}`, variant.id));
    if (!state.images.length) {
      addText(imageList, 'p', 'Chưa có ảnh trong thư viện sản phẩm.', 'product-empty');
      return;
    }
    for (const image of state.images) {
      const card = document.createElement('article'); card.className = 'product-image-card';
      const preview = document.createElement('img'); preview.src = image.imageUrl; preview.alt = image.altText || 'Ảnh sản phẩm'; preview.loading = 'lazy';
      const details = document.createElement('div'); details.className = 'product-image-fields';
      const targetVariant = product.variants.find((variant) => variant.id === image.variantId);
      addText(details, 'strong', image.variantId ? `${targetVariant?.sku || 'Biến thể'} · ${targetVariant?.colorName || ''}` : 'Ảnh chung');
      if (image.isPrimary) addText(details, 'span', 'Ảnh chính', 'product-status-pill');
      const altLabel = document.createElement('label'); altLabel.textContent = 'Chú thích';
      const altInput = document.createElement('input'); altInput.maxLength = 250; altInput.value = image.altText || ''; altLabel.append(altInput);
      const orderLabel = document.createElement('label'); orderLabel.textContent = 'Thứ tự';
      const orderInput = document.createElement('input'); orderInput.type = 'number'; orderInput.min = '0'; orderInput.max = '10000'; orderInput.step = '1'; orderInput.value = Number(image.sortOrder); orderLabel.append(orderInput);
      const actions = document.createElement('div'); actions.className = 'product-image-actions';
      const saveButton = document.createElement('button'); saveButton.type = 'button'; saveButton.className = 'product-secondary'; saveButton.textContent = 'Lưu ảnh';
      saveButton.addEventListener('click', () => updateImage(image.id, { altText: altInput.value.trim() || null, sortOrder: Number(orderInput.value) }));
      const primaryButton = document.createElement('button'); primaryButton.type = 'button'; primaryButton.className = 'product-secondary'; primaryButton.textContent = image.isPrimary ? 'Ảnh chính' : 'Đặt ảnh chính'; primaryButton.disabled = Boolean(image.isPrimary);
      primaryButton.addEventListener('click', () => updateImage(image.id, { isPrimary: true }));
      const deleteButton = document.createElement('button'); deleteButton.type = 'button'; deleteButton.className = 'product-secondary is-danger'; deleteButton.textContent = 'Xóa ảnh';
      deleteButton.addEventListener('click', async () => {
        try {
          await request(`admin/products/${encodeURIComponent(product.id)}/images/${encodeURIComponent(image.id)}`, { method: 'DELETE' });
          await loadProductImages(product);
          announce('Đã xóa ảnh sản phẩm.');
        } catch (error) { announce(error.message, true); }
      });
      actions.append(saveButton, primaryButton, deleteButton);
      details.append(altLabel, orderLabel, actions); card.append(preview, details); imageList.append(card);
    }
  }

  async function loadProductImages(product) {
    if (!product || !imageList) return;
    try {
      const payload = await request(`admin/products/${encodeURIComponent(product.id)}/images`);
      state.images = payload.data?.images || [];
      renderImageGallery(product);
    } catch (error) {
      state.images = [];
      imageList.replaceChildren();
      addText(imageList, 'p', error.message || 'Không tải được thư viện ảnh.', 'product-empty');
    }
  }

  async function updateImage(imageId, changes) {
    const productId = state.editingId;
    if (!productId) return;
    try {
      await request(`admin/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`, {
        method: 'PATCH', body: JSON.stringify(changes),
      });
      const product = state.products.find((item) => item.id === productId);
      await loadProductImages(product);
      announce('Đã cập nhật thứ tự hoặc ảnh chính.');
    } catch (error) { announce(error.message, true); }
  }

  function renderStockMovements(movements) {
    const rows = byId('product-stock-movement-rows');
    rows.replaceChildren();
    if (!movements.length) {
      const row = document.createElement('tr');
      const cell = addText(row, 'td', 'Chưa có lần điều chỉnh tồn kho nào được ghi nhận.', 'product-empty');
      cell.colSpan = 6;
      rows.append(row);
      return;
    }

    const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
    for (const movement of movements) {
      const row = document.createElement('tr');
      const changedAt = new Date(movement.changedAt);
      addText(row, 'td', Number.isNaN(changedAt.getTime()) ? movement.changedAt : dateFormat.format(changedAt));
      const product = document.createElement('td');
      addText(product, 'span', movement.productName);
      addText(product, 'small', movement.productSlug, 'product-row-sub');
      row.append(product);
      addText(row, 'td', `${movement.sku} · ${movement.colorName}`);
      const delta = movement.newQuantity - movement.previousQuantity;
      addText(row, 'td', `${movement.previousQuantity} → ${movement.newQuantity} (${delta > 0 ? '+' : ''}${delta})`);
      addText(row, 'td', movement.reason);
      addText(row, 'td', movement.changedByName || 'Tài khoản đã xóa');
      rows.append(row);
    }
  }

  function renderInventory() {
    const root = byId('product-inventory-rows');
    root.replaceChildren();
    const query = (byId('inventory-search')?.value || '').trim().toLocaleLowerCase('vi');
    const stockFilter = byId('inventory-state-filter')?.value || '';
    const sort = byId('inventory-sort')?.value || 'name';
    const entries = state.products.flatMap((product) => product.variants.map((variant) => ({ product, variant })))
      .filter(({ product, variant }) => {
        const category = state.categories.find((item) => item.slug === product.categorySlug);
        const searchable = [product.name, product.slug, variant.sku, variant.colorName, category?.name]
          .join(' ').toLocaleLowerCase('vi');
        const stock = Number(variant.stockQuantity || 0);
        return (!query || searchable.includes(query))
          && (!stockFilter || (stockFilter === 'zero' ? stock === 0 : stock > 0));
      })
      .sort((a, b) => {
        const aStock = Number(a.variant.stockQuantity || 0);
        const bStock = Number(b.variant.stockQuantity || 0);
        if (sort === 'stock-asc') return aStock - bStock || a.product.name.localeCompare(b.product.name, 'vi');
        if (sort === 'stock-desc') return bStock - aStock || a.product.name.localeCompare(b.product.name, 'vi');
        return a.product.name.localeCompare(b.product.name, 'vi') || a.variant.sku.localeCompare(b.variant.sku, 'vi');
      });

    if (!entries.length) {
      const row = document.createElement('tr');
      const message = state.products.length ? 'Không có biến thể khớp bộ lọc.' : 'Chưa có sản phẩm trong database.';
      const cell = addText(row, 'td', message, 'product-empty'); cell.colSpan = 6; root.append(row); return;
    }

    for (const { product, variant } of entries) {
      const row = document.createElement('tr');
      addText(row, 'td', product.name);
      const category = state.categories.find((item) => item.slug === product.categorySlug);
      addText(row, 'td', category?.name || product.categoryName || 'Chưa phân loại');
      addText(row, 'td', variant.sku);
      addText(row, 'td', variant.colorName);
      addText(row, 'td', new Intl.NumberFormat('vi-VN').format(Number(variant.stockQuantity || 0)));
      const actionCell = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = 'Điều chỉnh'; button.dataset.action = 'edit-stock';
      button.dataset.id = product.id; button.dataset.variantId = variant.id;
      actionCell.append(button); row.append(actionCell); root.append(row);
    }
  }

  async function loadStockMovements() {
    announce('Đang tải lịch sử tồn kho…');
    try {
      const payload = await request('admin/products/inventory/movements?limit=100');
      const movements = payload.data?.movements || [];
      renderStockMovements(movements);
      announce(movements.length ? `Đã tải ${movements.length} lần điều chỉnh từ database.` : 'Chưa có lần điều chỉnh tồn kho nào được ghi nhận.');
    } catch (error) {
      renderStockMovements([]);
      announce(error.message || 'Không tải được lịch sử tồn kho.', true);
    }
  }

  function csvCell(value) {
    let text = String(value ?? '');
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function exportProductsCsv() {
    const rows = [['Sản phẩm', 'Slug', 'Danh mục', 'SKU', 'Biến thể', 'Giá', 'Giá ưu đãi', 'Tồn kho', 'Trạng thái']];
    for (const product of state.visibleProducts) {
      const category = state.categories.find((item) => item.slug === product.categorySlug);
      for (const variant of product.variants) {
        rows.push([
          product.name, product.slug, category?.name || product.categoryName || '', variant.sku,
          variant.colorName, variant.price, variant.salePrice ?? '', variant.stockQuantity,
          product.status === 'active' ? 'Đang bán' : 'Đang ẩn',
        ]);
      }
    }
    const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `goc-desk-products-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function setView(view) {
    state.view = view;
    for (const button of document.querySelectorAll('[data-product-view]')) {
      if (button.dataset.productView === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    for (const panel of document.querySelectorAll('[data-product-panel]')) panel.hidden = panel.dataset.productPanel !== view;
    editor.hidden = true;
    const titles = { products: 'Tất cả sản phẩm', inventory: 'Tồn kho', categories: 'Danh mục sản phẩm', 'inventory-history': 'Lịch sử tồn kho' };
    byId('products-title').textContent = titles[view] || titles.products;
    byId('products-breadcrumb').textContent = byId('products-title').textContent;
    byId('products-description').textContent = view === 'products'
      ? 'Giá, tồn kho và trạng thái hiển thị được lưu qua Backend.'
      : view === 'inventory' ? 'Xem và điều chỉnh tồn kho theo từng biến thể.'
        : view === 'inventory-history' ? 'Các lần điều chỉnh tồn kho được ghi từ giao dịch thật.'
          : 'Quản lý danh mục đang xuất hiện trong danh sách sản phẩm.';
    byId('product-create').hidden = view !== 'products';
    if (view === 'inventory-history') loadStockMovements();
  }

  async function load({ keepEditor = false } = {}) {
    announce('Đang tải dữ liệu sản phẩm và danh mục…');
    try {
      const [productResponse, categoryResponse, brandResponse, useCaseResponse] = await Promise.all([
        request('admin/products?limit=100'),
        request('admin/categories?limit=100'),
        request('admin/brands?status=active&limit=100'),
        request('admin/use-cases?limit=100'),
      ]);
      const summaries = productResponse.data || [];
      state.categories = categoryResponse.data || [];
      state.brands = brandResponse.data || [];
      state.useCases = useCaseResponse.data || [];
      state.products = await Promise.all(summaries.map(async (summary) => {
        const detail = await request(`admin/products/${encodeURIComponent(summary.id)}`);
        return { ...summary, ...(detail.data || {}) };
      }));
      if (exportButton) exportButton.disabled = false;
      renderCategories();
      renderCatalogClassifications();
      renderProducts();
      renderInventory();
      if (keepEditor && state.editingId) {
        const current = state.products.find((item) => item.id === state.editingId);
        if (current) {
          renderVariants(current);
          await loadProductImages(current);
        }
      }
      announce('Đã tải dữ liệu trực tiếp từ Backend.');
    } catch (error) {
      state.products = [];
      if (exportButton) exportButton.disabled = true;
      state.categories = [];
      state.brands = [];
      state.useCases = [];
      renderProducts();
      renderInventory();
      renderCategories();
      renderCatalogClassifications();
      announce(error.message || 'Không thể tải dữ liệu. Hãy kiểm tra Backend và MySQL.', true);
    }
  }

  function openEditor(product = null) {
    productForm.reset();
    delete productForm.dataset.recordId;
    state.editingId = product?.id || '';
    byId('product-form-title').textContent = product ? `Chỉnh sửa: ${product.name}` : 'Thêm sản phẩm';
    createVariantFields.hidden = Boolean(product);
    for (const field of productForm.elements) field.disabled = false;
    if (product) {
      productForm.dataset.recordId = product.id;
      productForm.elements.name.value = product.name;
      productForm.elements.slug.value = product.slug;
      productForm.elements.categorySlug.value = product.categorySlug || '';
      productForm.elements.brandSlug.value = product.brandSlug || '';
      const assignedUseCases = new Set(product.useCaseSlugs || []);
      Array.from(productForm.elements.useCaseSlugs.options).forEach((option) => { option.selected = assignedUseCases.has(option.value); });
      productForm.elements.shortDescription.value = product.shortDescription || '';
      productForm.elements.warrantyMonths.value = String(product.warrantyMonths || 12);
      productForm.elements.description.value = product.description || '';
      productForm.elements.specifications.value = specificationsText(product.specifications);
      productForm.elements.imageUrl.value = product.imageUrl || '';
      productForm.elements.slug.disabled = true;
      for (const name of ['sku', 'colorName', 'colorHex', 'price', 'stockQuantity']) productForm.elements[name].required = false;
      byId('product-variants').hidden = false;
      renderVariants(product);
      variantForm.hidden = false;
      byId('product-image-manager').hidden = false;
      loadProductImages(product);
    } else {
      productForm.elements.slug.disabled = false;
      for (const name of ['sku', 'colorName', 'price', 'stockQuantity']) productForm.elements[name].required = true;
      byId('product-variants').hidden = true;
      byId('product-image-manager').hidden = true;
    }
    document.querySelectorAll('[data-product-panel]').forEach((panel) => { panel.hidden = true; });
    editor.hidden = false;
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeEditor() {
    editor.hidden = true;
    state.editingId = '';
    setView(state.view);
  }

  productForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!productForm.reportValidity()) return;
    const id = productForm.dataset.recordId;
    const name = productForm.elements.name.value.trim();
    const categorySlug = productForm.elements.categorySlug.value;
    const imageUrl = productForm.elements.imageUrl.value.trim();
    try {
      if (id) {
        await request(`admin/products/${encodeURIComponent(id)}`, {
          method: 'PATCH', body: JSON.stringify({
            name,
            shortDescription: productForm.elements.shortDescription.value.trim(),
            description: productForm.elements.description.value.trim(),
            warrantyMonths: Number(productForm.elements.warrantyMonths.value),
          }),
        });
        await request(`admin/products/${encodeURIComponent(id)}/classification`, {
          method: 'PATCH', body: JSON.stringify({
            categorySlug,
            brandSlug: productForm.elements.brandSlug.value || null,
            useCaseSlugs: Array.from(productForm.elements.useCaseSlugs.selectedOptions, (option) => option.value),
          }),
        });
        await request(`admin/products/${encodeURIComponent(id)}/specifications`, {
          method: 'PATCH', body: JSON.stringify({ specifications: readSpecifications(productForm.elements.specifications.value) }),
        });
        const current = state.products.find((item) => item.id === id);
        if (imageUrl && imageUrl !== current?.imageUrl) {
          await request(`admin/products/${encodeURIComponent(id)}/image`, { method: 'PUT', body: JSON.stringify({ imageUrl }) });
        }
      } else {
        const selectedCategory = state.categories.find((item) => item.slug === categorySlug);
        if (!selectedCategory || selectedCategory.status !== 'active') throw new Error('Chọn một danh mục đang hiển thị.');
        const slug = productForm.elements.slug.value.trim() || slugify(name);
        const initialSale = readSaleFields(productForm);
        await request('admin/products', {
          method: 'POST', body: JSON.stringify({
            name, slug, categorySlug,
            shortDescription: productForm.elements.shortDescription.value.trim(),
            description: productForm.elements.description.value.trim(),
            warrantyMonths: Number(productForm.elements.warrantyMonths.value),
            brandSlug: productForm.elements.brandSlug.value || null,
            useCaseSlugs: Array.from(productForm.elements.useCaseSlugs.selectedOptions, (option) => option.value),
            specifications: readSpecifications(productForm.elements.specifications.value),
            ...(imageUrl ? { imageUrl } : {}),
            variants: [{
              sku: productForm.elements.sku.value.trim(),
              colorName: productForm.elements.colorName.value.trim(),
              colorHex: productForm.elements.colorHex.value,
              price: Number(productForm.elements.price.value),
              ...initialSale,
              stockQuantity: Number(productForm.elements.stockQuantity.value),
              ...(productForm.elements.variantImageUrl.value.trim() ? { imageUrl: productForm.elements.variantImageUrl.value.trim() } : {}),
            }],
          }),
        });
      }
      closeEditor();
      await load();
      announce(id ? 'Đã cập nhật sản phẩm trong database.' : 'Đã tạo sản phẩm và biến thể trong database.');
    } catch (error) { announce(error.message, true); }
  });

  imageUploadForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const product = state.products.find((item) => item.id === state.editingId);
    const file = imageUploadForm.elements.image.files?.[0];
    if (!product || !file) return;
    const body = new FormData();
    body.append('image', file);
    const variantId = byId('product-image-variant').value;
    if (variantId) body.append('variantId', variantId);
    if (imageUploadForm.elements.altText.value.trim()) body.append('altText', imageUploadForm.elements.altText.value.trim());
    if (imageUploadForm.elements.isPrimary.checked) body.append('isPrimary', 'true');
    try {
      await request(`admin/products/${encodeURIComponent(product.id)}/images`, { method: 'POST', body });
      imageUploadForm.reset();
      await load({ keepEditor: true });
      announce('Đã tải ảnh lên và lưu vào thư viện sản phẩm.');
    } catch (error) { announce(error.message, true); }
  });

  variantForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!variantForm.reportValidity() || !state.editingId) return;
    const body = {
      sku: variantForm.elements.sku.value.trim(),
      colorName: variantForm.elements.colorName.value.trim(),
      colorHex: variantForm.elements.colorHex.value,
      price: Number(variantForm.elements.price.value),
      ...readSaleFields(variantForm),
      stockQuantity: Number(variantForm.elements.stockQuantity.value),
      ...(variantForm.elements.imageUrl.value.trim() ? { imageUrl: variantForm.elements.imageUrl.value.trim() } : {}),
    };
    try {
      await request(`admin/products/${encodeURIComponent(state.editingId)}/variants`, { method: 'POST', body: JSON.stringify(body) });
      variantForm.reset();
      await load({ keepEditor: true });
      announce('Đã thêm biến thể trong database.');
    } catch (error) { announce(error.message, true); }
  });

  byId('category-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    try {
      await request('admin/categories', { method: 'POST', body: JSON.stringify({ name: form.elements.name.value.trim(), slug: form.elements.slug.value.trim() || slugify(form.elements.name.value) }) });
      form.reset();
      await load();
      announce('Đã tạo danh mục trong database.');
    } catch (error) { announce(error.message, true); }
  });

  document.querySelectorAll('[data-product-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.productView)));
  byId('product-create').addEventListener('click', () => openEditor());
  byId('product-editor-close').addEventListener('click', closeEditor);
  byId('product-search').addEventListener('input', (event) => { state.query = event.target.value.trim(); renderProducts(); });
  byId('product-state-filter').addEventListener('change', (event) => { state.status = event.target.value; renderProducts(); });
  byId('product-category-filter')?.addEventListener('change', (event) => { state.categorySlug = event.target.value; renderProducts(); });
  byId('product-stock-filter')?.addEventListener('change', (event) => { state.stock = event.target.value; renderProducts(); });
  byId('product-sort')?.addEventListener('change', (event) => { state.sort = event.target.value; renderProducts(); });
  exportButton?.addEventListener('click', exportProductsCsv);
  byId('product-stock-history-reload')?.addEventListener('click', loadStockMovements);
  byId('inventory-search')?.addEventListener('input', renderInventory);
  byId('inventory-state-filter')?.addEventListener('change', renderInventory);
  byId('inventory-sort')?.addEventListener('change', renderInventory);

  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const product = state.products.find((item) => item.id === button.dataset.id);
    const category = state.categories.find((item) => item.id === button.dataset.id);
    try {
      if (button.dataset.action === 'edit' && product) openEditor(product);
      if (button.dataset.action === 'edit-stock' && product) {
        openEditor(product);
        window.setTimeout(() => {
          const variantRow = [...document.querySelectorAll('.variant-row')].find((item) => item.dataset.variantId === button.dataset.variantId);
          variantRow?.querySelector('[name="stockQuantity"]')?.focus();
        }, 0);
      }
      if (button.dataset.action === 'visibility' && product) {
        const nextStatus = product.status === 'active' ? 'hidden' : 'active';
        await request(`admin/products/${encodeURIComponent(product.id)}/status`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
        await load();
        announce(nextStatus === 'active' ? 'Đã hiển thị sản phẩm.' : 'Đã ẩn sản phẩm.');
      }
      if (button.dataset.action === 'category-visibility' && category) {
        const nextStatus = category.status === 'active' ? 'hidden' : 'active';
        await request(`admin/categories/${encodeURIComponent(category.id)}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
        await load();
        announce(nextStatus === 'active' ? 'Đã hiển thị danh mục.' : 'Đã ẩn danh mục.');
      }
    } catch (error) { announce(error.message, true); }
  });

  byId('admin-auth-status')?.querySelector('button')?.addEventListener('click', load);
  window.GDAdminAuth.ready.then((user) => { if (user) load(); });
})();
