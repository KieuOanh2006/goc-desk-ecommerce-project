(async function (catalog) {
  'use strict';
  const form = document.getElementById('catalog-filters');
  const grid = document.getElementById('catalog-products');
  const count = document.getElementById('results-count');
  const empty = document.getElementById('catalog-empty');
  const sort = document.getElementById('catalog-sort');
  const search = document.getElementById('catalog-search');
  const status = document.getElementById('catalog-status');
  const end = document.getElementById('catalog-end');
  if (!catalog || !form || !grid || !count || !empty || !sort || !search || !status || !end) return;

  const params = new URLSearchParams(window.location.search);
  const headerSearch = document.querySelector('.search-bar input[name="q"]');
  const pluralValues = (name) => (params.getAll(name).flatMap((value) => value.split(',')).filter(Boolean));

  function renderOptions(group, entries, { colors = false } = {}) {
    const fieldset = form.querySelector(`[data-filter-group="${group}"]`);
    const legend = fieldset?.querySelector('legend');
    if (!fieldset || !legend) return;
    fieldset.replaceChildren(legend);
    for (const entry of entries) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = group;
      input.value = entry.id;
      input.checked = pluralValues(group).includes(entry.id);
      label.append(input);
      if (colors) {
        const swatch = document.createElement('i');
        swatch.className = 'filter-color';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.setProperty('--swatch', entry.hex);
        label.append(swatch, document.createTextNode(` ${entry.name}`));
      } else {
        label.append(document.createTextNode(` ${entry.name}`));
      }
      fieldset.append(label);
    }
  }

  function selectedValues(name) {
    return Array.from(form.querySelectorAll(`input[name="${name}"]:checked`), (input) => input.value);
  }

  function update(saveUrl = true) {
    const values = new FormData(form);
    const criteria = {
      q: search.value.trim(),
      categories: values.getAll('category'),
      brands: values.getAll('brand'),
      colors: values.getAll('color'),
      uses: values.getAll('use'),
      price: values.get('price'),
      sort: sort.value,
    };
    const result = catalog.filterProducts(criteria);
    const fragment = document.createDocumentFragment();
    for (const product of result) {
      const template = document.createElement('template');
      template.innerHTML = catalog.card(product).trim();
      fragment.append(template.content);
    }
    grid.replaceChildren(fragment);
    globalThis.GocDeskCartButtons.mount(grid);
    count.textContent = String(result.length);
    const totalLabel = document.querySelector('.catalog-top h2 span');
    if (totalLabel) totalLabel.textContent = String(catalog.products.length).padStart(2, '0');
    empty.hidden = result.length > 0;
    end.hidden = result.length === 0;
    status.textContent = `${result.length} / ${catalog.products.length} sản phẩm${criteria.q ? ` cho “${criteria.q}”` : ''}`;

    if (saveUrl) {
      const next = new URL(window.location.href);
      next.search = '';
      if (criteria.q) next.searchParams.set('q', criteria.q);
      for (const [name, selected] of [
        ['category', criteria.categories], ['brand', criteria.brands],
        ['color', criteria.colors], ['use', criteria.uses],
      ]) if (selected.length) next.searchParams.set(name, selected.join(','));
      if (criteria.price && criteria.price !== 'all') next.searchParams.set('price', criteria.price);
      if (criteria.sort !== 'default') next.searchParams.set('sort', criteria.sort);
      try { window.history.replaceState(null, '', next); } catch (_) { /* Trang vẫn lọc được nếu history bị giới hạn. */ }
    }
  }

  await (catalog.ready || Promise.resolve());
  if (!catalog.apiAvailable) {
    grid.replaceChildren();
    status.textContent = catalog.apiError || 'Không thể tải dữ liệu cửa hàng. Hãy kiểm tra kết nối rồi tải lại trang.';
    count.textContent = '0';
    empty.hidden = false;
    end.hidden = true;
    return;
  }

  renderOptions('category', catalog.categories);
  renderOptions('brand', catalog.brands);
  renderOptions('use', catalog.useCases);
  const colors = new Map();
  for (const product of catalog.products) for (const color of product.colors) {
    if (!colors.has(color.name)) colors.set(color.name, { id: color.name, name: color.name, hex: color.hex });
  }
  renderOptions('color', Array.from(colors.values()), { colors: true });

  search.value = params.get('q') || '';
  if (headerSearch) headerSearch.value = search.value;
  for (const input of form.querySelectorAll('input[type="radio"][name="price"]')) {
    input.checked = input.value === (params.get('price') || 'all');
  }
  sort.value = ['price-asc', 'price-desc', 'name'].includes(params.get('sort')) ? params.get('sort') : 'default';
  form.addEventListener('change', () => update());
  form.addEventListener('submit', (event) => event.preventDefault());
  search.addEventListener('input', () => update());
  if (headerSearch) headerSearch.addEventListener('input', () => { search.value = headerSearch.value; update(); });
  sort.addEventListener('change', () => update());
  document.querySelectorAll('[data-clear-filters]').forEach((button) => button.addEventListener('click', () => {
    form.reset(); search.value = ''; sort.value = 'default'; if (headerSearch) headerSearch.value = ''; update();
  }));
  update(false);
})(globalThis.GocDeskCatalog);
