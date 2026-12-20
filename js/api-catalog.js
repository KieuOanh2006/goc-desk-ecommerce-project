(() => {
  'use strict';

  if (/setup-3d\.html$/.test(globalThis.location?.pathname || '') && ['share', 'share-preview'].some(key => new URLSearchParams(globalThis.location.search).has(key))) return;

  const catalog = globalThis.GocDeskCatalog;
  const legacyProducts = new Map(catalog.products.map((product) => [product.id, product]));
  const fallbackImage = 'images/setup-3d-fallback.svg';
  const textEntities = {
    amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—',
    hellip: '…', copy: '©', trade: '™',
  };
  const legacyAliases = new Map([
    ['đen', 'black'], ['kem', 'cream'], ['trắng', 'white'], ['xanh sage', 'sage'],
    ['nâu', 'brown'], ['gỗ sáng', 'oak'],
  ]);

  catalog.safeImageUrl = safeImage;
  catalog.decodeText = decodeText;

  function decodeText(value) {
    return String(value ?? '').replace(/&(#(?:x[\da-f]{1,6}|\d{1,7})|amp|quot|apos|lt|gt|nbsp|lsquo|rsquo|ldquo|rdquo|ndash|mdash|hellip|copy|trade);/gi, (match, entity) => {
      if (entity[0] !== '#') return textEntities[entity.toLowerCase()] || match;
      const codePoint = entity[1]?.toLowerCase() === 'x'
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10);
      if (!Number.isInteger(codePoint) || codePoint < 1 || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return match;
      return String.fromCodePoint(codePoint);
    });
  }

  function safeImage(value) {
    if (typeof value !== 'string' || !value.trim()) return fallbackImage;
    const trimmed = value.trim();
    if (/^https:\/\//i.test(trimmed)) {
      try {
        const url = new URL(trimmed);
        return url.protocol === 'https:' && !url.username && !url.password ? trimmed : fallbackImage;
      } catch { return fallbackImage; }
    }
    if (/^(?:\/?images\/)[^?#\\\u0000-\u001f]+$/u.test(trimmed) && !trimmed.split('/').includes('..')) {
      return trimmed.replace(/^\//, '');
    }
    if (/^\/?uploads\/[0-9a-f-]{36}\.webp$/iu.test(trimmed)) return trimmed.replace(/^\//, '');
    return fallbackImage;
  }

  function mapVariant(variant, product, legacy) {
    const name = decodeText(variant.colorName || 'Màu mặc định');
    const oldColor = legacy?.colors.find((color) => color.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'));
    return {
      id: String(variant.id),
      variantId: String(variant.id),
      sku: String(variant.sku || ''),
      name,
      hex: /^#[0-9a-fA-F]{6}$/.test(variant.colorHex || '') ? variant.colorHex : '#a9a39a',
      image: safeImage(variant.imageUrl || product.imageUrl),
      price: Number(variant.effectivePrice ?? variant.price ?? product.priceFrom ?? 0),
      basePrice: Number(variant.price ?? product.priceFrom ?? 0),
      stockQuantity: Number(variant.stockQuantity || 0),
      generated: false,
      legacyIds: oldColor ? [oldColor.id] : [legacyAliases.get(name.toLocaleLowerCase('vi'))].filter(Boolean),
    };
  }

  function mapProduct(product) {
    const legacy = legacyProducts.get(product.slug);
    const mapped = {
      id: String(product.slug),
      backendId: String(product.id),
      name: decodeText(product.name),
      fullName: decodeText(product.name),
      description: decodeText(product.shortDescription || ''),
      brand: String(product.brandSlug || ''),
      brandSlug: String(product.brandSlug || ''),
      brandName: decodeText(product.brandName || ''),
      category: String(product.categorySlug || ''),
      categoryName: decodeText(product.categoryName || ''),
      uses: Array.isArray(product.uses) ? product.uses.map(String) : [],
      price: Number(product.priceFrom ?? 0),
      image: safeImage(product.imageUrl),
      colors: [],
    };
    mapped.colors = (Array.isArray(product.variants) ? product.variants : [])
      .map((variant) => mapVariant(variant, product, legacy));
    if (mapped.colors.length) mapped.image = mapped.colors[0].image === fallbackImage
      ? mapped.image : mapped.colors[0].image;
    return mapped;
  }

  async function list(path) {
    const response = await globalThis.GocDeskApi.request(path, { cache: 'no-store' });
    const payload = await globalThis.GocDeskApi.json(response);
    if (!response.ok || payload.success === false) {
      throw new Error(payload.message || 'Chưa thể tải dữ liệu cửa hàng.');
    }
    if (!Array.isArray(payload.data)) throw new Error('Dữ liệu cửa hàng trả về không hợp lệ.');
    return payload.data;
  }

  catalog.ready = Promise.all([
    list('products'),
    list('categories?limit=100'),
    list('brands?limit=100'),
    list('use-cases?limit=100'),
  ]).then(([products, categories, brands, useCases]) => {
    catalog.products.splice(0, catalog.products.length, ...products.map(mapProduct));
    catalog.categories.splice(0, catalog.categories.length, ...categories.map((category) => ({
      id: String(category.slug), name: decodeText(category.name), backendId: String(category.id),
    })));
    catalog.brands = brands.map((brand) => ({ id: String(brand.slug), name: decodeText(brand.name), backendId: String(brand.id) }));
    catalog.useCases = useCases.map((useCase) => ({ id: String(useCase.slug), name: decodeText(useCase.name), backendId: String(useCase.id) }));
    catalog.apiAvailable = true;
    catalog.apiError = '';
    return catalog.products;
  }).catch((error) => {
    catalog.products.splice(0, catalog.products.length);
    catalog.categories.splice(0, catalog.categories.length);
    catalog.brands = [];
    catalog.useCases = [];
    catalog.apiAvailable = false;
    catalog.apiError = error.message || 'Không thể tải dữ liệu cửa hàng.';
    return [];
  });
})();
