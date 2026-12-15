require('dotenv').config({ quiet: true });

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const mysql = require('mysql2/promise');

const backendRoot = path.resolve(__dirname, '..');
const repositoryRoot = path.resolve(backendRoot, '..');
const demoDatabaseName = 'goc_desk_demo';
const expectedConfirmation = `--confirm-database=${demoDatabaseName}`;
const productRendererKeys = new Set(['keyboard', 'mouse', 'lamp', 'stand', 'pad', 'organize']);

function assertSafeTarget() {
  if (process.env.NODE_ENV !== 'development') throw new Error('Run only when NODE_ENV=development.');
  if (process.env.DB_NAME !== demoDatabaseName || !process.argv.includes(expectedConfirmation)) {
    throw new Error(`Set DB_NAME=${demoDatabaseName} and pass ${expectedConfirmation}.`);
  }
  if (!['127.0.0.1', 'localhost', '::1'].includes(String(process.env.DB_HOST || '').toLowerCase())) {
    throw new Error('The local demo database can only be prepared on localhost.');
  }
  if (process.env.CONFIRM_RELEASE_DATABASE) throw new Error('Release database settings are not allowed for a local demo.');
}

function loadCatalog() {
  require(path.join(repositoryRoot, 'js/product-data.js'));
  const catalog = globalThis.GocDeskCatalog;
  if (!catalog || catalog.categories.length !== 6 || catalog.products.length !== 8) {
    throw new Error('The local product catalog must contain the six categories and eight approved products.');
  }
  for (const product of catalog.products) {
    const dimensions = product.studioDimensionsMeters;
    if (!productRendererKeys.has(product.category)
      || !dimensions
      || ['width', 'depth', 'height'].some((key) => !Number.isFinite(Number(dimensions[key])) || Number(dimensions[key]) <= 0)) {
      throw new Error(`A supported Studio model with valid dimensions is required for ${product.id}.`);
    }
    for (const image of [product.image, ...product.colors.map((color) => color.image)]) {
      const fullPath = path.resolve(repositoryRoot, image);
      if (!fullPath.startsWith(repositoryRoot + path.sep) || !fs.existsSync(fullPath)) {
        throw new Error(`A product image is missing from the local repository: ${image}`);
      }
    }
  }
  return catalog;
}

function applyMigrations() {
  const result = spawnSync(process.execPath, ['scripts/migrate-database.js'], {
    cwd: backendRoot,
    stdio: 'inherit',
    env: { ...process.env, DB_NAME: demoDatabaseName, NODE_ENV: 'development' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Migrations failed for the isolated local demo database.');
}

async function createDatabase() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: false,
    connectTimeout: 10000,
  });
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${demoDatabaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  } finally { await connection.end(); }
}

function wasInserted(result) {
  return Number(result.affectedRows) > 0;
}

async function seedCatalog(connection, catalog) {
  const categoryIds = new Map();
  for (const [index, category] of catalog.categories.entries()) {
    await connection.execute(
      `INSERT INTO categories (name, slug, description, sort_order, status)
       VALUES (?, ?, ?, ?, 'active') ON DUPLICATE KEY UPDATE status = 'active'`,
      [category.name, category.id, `Danh mục sản phẩm ${category.name} của Góc Desk.`, index + 1],
    );
    const [[row]] = await connection.execute('SELECT id FROM categories WHERE slug = ? LIMIT 1', [category.id]);
    categoryIds.set(category.id, row.id);
  }

  await connection.execute(
    `INSERT INTO brands (name, slug, status) VALUES ('HyperWork', 'hyperwork', 'active')
     ON DUPLICATE KEY UPDATE status = 'active'`,
  );
  const [[brand]] = await connection.execute("SELECT id FROM brands WHERE slug = 'hyperwork' LIMIT 1");
  const useCaseIds = new Map();
  for (const [slug, name] of [['work', 'Làm việc'], ['study', 'Học tập']]) {
    await connection.execute(
      'INSERT INTO use_cases (name, slug, description) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)',
      [name, slug, `Sản phẩm phù hợp cho nhu cầu ${name.toLowerCase()}.`],
    );
    const [[row]] = await connection.execute('SELECT id FROM use_cases WHERE slug = ? LIMIT 1', [slug]);
    useCaseIds.set(slug, row.id);
  }

  let newProductCount = 0;
  let newVariantCount = 0;
  let newModelCount = 0;
  for (const product of catalog.products) {
    const categoryId = categoryIds.get(product.category);
    if (!categoryId) throw new Error(`Missing demo category for ${product.slug || product.id}.`);
    const warrantySpec = product.specs?.find(([name]) => /bảo hành/i.test(name))?.[1] || '';
    const warrantyMonths = Number(warrantySpec.match(/\d+/)?.[0] || 12);
    const [insertedProduct] = await connection.execute(
      `INSERT INTO products
         (category_id, brand_id, name, slug, short_description, description, specifications, warranty_months, status)
       VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, 'active')
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
      [categoryId, brand.id, product.name, product.id, product.description || null,
        (product.features || []).join('\n') || product.description || null,
        JSON.stringify(product.specs || []), warrantyMonths],
    );
    if (wasInserted(insertedProduct)) newProductCount += 1;
    const [[storedProduct]] = await connection.execute('SELECT id FROM products WHERE slug = ? LIMIT 1', [product.id]);
    for (const useCase of product.uses || []) {
      const useCaseId = useCaseIds.get(useCase);
      if (useCaseId) await connection.execute('INSERT IGNORE INTO product_use_cases (product_id, use_case_id) VALUES (?, ?)', [storedProduct.id, useCaseId]);
    }
    await addProductImage(connection, storedProduct.id, null, product.image, `${product.name} · ảnh sản phẩm`, 0, true);
    const dimensions = product.studioDimensionsMeters;
    const [modelResult] = await connection.execute(
      `INSERT INTO product_3d_models
         (product_id, renderer_type, renderer_key, width, depth, height, surface_type, is_active)
       VALUES (?, 'procedural', ?, ?, ?, ?, 'desk', TRUE)
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
      [storedProduct.id, product.category, dimensions.width, dimensions.depth, dimensions.height],
    );
    if (wasInserted(modelResult)) newModelCount += 1;

    for (const [index, color] of product.colors.entries()) {
      const sku = `${product.id}-${color.id}`.toUpperCase();
      const [existingVariants] = await connection.execute('SELECT id FROM product_variants WHERE sku = ? LIMIT 1', [sku]);
      let variantId = existingVariants[0]?.id;
      if (!variantId) {
        const [insertedVariant] = await connection.execute(
          `INSERT INTO product_variants (product_id, sku, color_name, color_hex, price, stock_quantity, status)
           VALUES (?, ?, ?, ?, ?, 20, 'active')`,
          [storedProduct.id, sku, color.name, color.hex || null, product.price],
        );
        variantId = insertedVariant.insertId;
        newVariantCount += 1;
        await connection.execute(
          `INSERT INTO product_stock_movements
             (product_id, variant_id, changed_by_user_id, previous_quantity, new_quantity, reason)
           VALUES (?, ?, NULL, 0, 20, 'Tồn kho ban đầu của dữ liệu demo local')`,
          [storedProduct.id, variantId],
        );
      } else {
        const [[variant]] = await connection.execute('SELECT product_id FROM product_variants WHERE id = ? LIMIT 1', [variantId]);
        if (String(variant.product_id) !== String(storedProduct.id)) throw new Error(`SKU ${sku} is already used by a different product.`);
      }
      await addProductImage(connection, storedProduct.id, variantId, color.image, `${product.name} · ${color.name}`, index, true);
    }
  }
  return {
    products: catalog.products.length, categories: catalog.categories.length,
    newProductCount, newVariantCount, newModelCount,
  };
}

async function addProductImage(connection, productId, variantId, imageUrl, altText, sortOrder, isPrimary) {
  const [existing] = await connection.execute(
    `SELECT id FROM product_images
     WHERE product_id = ? AND ${variantId === null ? 'variant_id IS NULL' : 'variant_id = ?'} AND image_url = ? LIMIT 1`,
    variantId === null ? [productId, imageUrl] : [productId, variantId, imageUrl],
  );
  if (existing.length) return;
  await connection.execute(
    `INSERT INTO product_images (product_id, variant_id, image_url, alt_text, sort_order, is_primary)
     VALUES (?, ?, ?, ?, ?, ?)`, [productId, variantId, imageUrl, altText, sortOrder, isPrimary],
  );
}

async function insertCommerceAndStudio(connection) {
  for (const [code, name, fee] of [
    ['HCMC', 'Thành phố Hồ Chí Minh', 30000], ['HANOI', 'Hà Nội', 35000], ['OTHER', 'Tỉnh thành khác', 45000],
  ]) {
    await connection.execute(
      `INSERT INTO shipping_rates (region_code, region_name, shipping_fee, is_active, valid_from, valid_until)
       VALUES (?, ?, ?, TRUE, CURRENT_TIMESTAMP, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 5 YEAR))
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`, [code, name, fee],
    );
  }
  await connection.execute(
    `INSERT INTO vouchers (code, name, description, discount_type, discount_value, minimum_order_amount, maximum_discount_amount,
       valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status)
     VALUES ('GDLOCAL10', 'Demo local · Giảm 10%', 'Voucher dùng trong môi trường local demo.', 'percent', 10, 100000, 100000,
       CURRENT_TIMESTAMP, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 5 YEAR), 1000, 3, TRUE, 'active')
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
  );
  await connection.execute(
    `INSERT INTO vouchers (code, name, description, discount_type, discount_value, minimum_order_amount,
       maximum_discount_amount, valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status)
     VALUES ('GDLOCALREWARD5K', 'Demo local · Voucher thành viên 5.000đ',
       'Voucher cấp khi đổi 20 điểm, dùng cho đơn từ 100.000đ.', 'fixed', 5000, 100000,
       5000, CURRENT_TIMESTAMP, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 5 YEAR), 1000, 1, FALSE, 'active')
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
  );

  for (const [code, name, type, parameters] of [
    ['order_earn_rate', 'Tích điểm theo đơn demo local', 'earn', { spendPerPoint: 10000 }],
    ['point_discount_value', 'Quy đổi điểm demo local', 'discount', { discountPerPoint: 100 }],
    ['redemption_cap', 'Giới hạn đổi điểm demo local', 'cap', { percent: 10 }],
    ['review_bonus', 'Thưởng đánh giá demo local', 'review', { points: 5 }],
  ]) {
    await connection.execute(
      `INSERT INTO loyalty_rules (code, name, rule_type, parameters, is_active)
       VALUES (?, ?, ?, CAST(? AS JSON), TRUE) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
      [code, name, type, JSON.stringify(parameters)],
    );
  }
  const [[tierCount]] = await connection.execute('SELECT COUNT(*) AS total FROM membership_tiers');
  if (Number(tierCount.total) === 0) {
    await connection.execute(
      `INSERT INTO membership_tiers (code, name, description, tier_rank, qualifying_spend_threshold, benefits, is_active)
       VALUES ('LOCAL-BASIC', 'Thành viên Góc Desk', 'Hạng thành viên trong local demo.', 1, 0, JSON_ARRAY('Theo dõi điểm thưởng'), TRUE)`,
    );
  }
  await connection.execute(
    `INSERT INTO rewards (name, description, reward_type, points_cost, is_active)
     SELECT 'Demo local · Ưu đãi thành viên', 'Phần thưởng mẫu để xem luồng điểm thưởng.', 'benefit', 20, TRUE
     WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE name = 'Demo local · Ưu đãi thành viên')`,
  );
  const [[rewardVoucher]] = await connection.execute(
    "SELECT id FROM vouchers WHERE code = 'GDLOCALREWARD5K' LIMIT 1",
  );
  await connection.execute(
    `INSERT INTO rewards (voucher_id, name, description, reward_type, points_cost, is_active)
     SELECT ?, 'Demo local · Voucher giảm 5.000đ',
       'Đổi 20 điểm để nhận voucher giảm 5.000đ cho đơn từ 100.000đ.', 'voucher', 20, TRUE
     WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE name = 'Demo local · Voucher giảm 5.000đ')`,
    [rewardVoucher.id],
  );

  await connection.execute(
    `INSERT INTO room_templates (name, slug, description, room_config, is_active)
     VALUES ('Góc làm việc demo local', 'local-demo-work-corner', 'Phòng mẫu cho bản demo local.', JSON_OBJECT('width', 3, 'depth', 3, 'height', 2.6), TRUE)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
  );
  for (const [code, name, type, key, dimensions, color] of [
    ['LOCAL-DESK', 'Bàn làm việc', 'desk', 'desk', { width: 1.2, depth: 0.65, height: 0.74 }, '#C79B6B'],
    ['LOCAL-CHAIR', 'Ghế làm việc', 'chair', 'chair', { width: 0.55, depth: 0.55, height: 0.9 }, '#8A8A8A'],
    ['LOCAL-PLANT', 'Cây trang trí', 'plant', 'plant', { width: 0.3, depth: 0.3, height: 0.6 }, '#5C8A56'],
    ['LOCAL-CABINET', 'Tủ thấp', 'cabinet', 'cabinet', { width: 0.8, depth: 0.35, height: 0.85 }, '#A47952'],
  ]) {
    await connection.execute(
      `INSERT INTO furniture_assets (asset_code, name, furniture_type, renderer_type, renderer_key, dimensions, default_color, is_active)
       VALUES (?, ?, ?, 'procedural', ?, CAST(? AS JSON), ?, TRUE) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
      [code, name, type, key, JSON.stringify(dimensions), color],
    );
  }
  const [[room]] = await connection.execute("SELECT id FROM room_templates WHERE slug = 'local-demo-work-corner' LIMIT 1");
  for (const [code, x, z] of [['LOCAL-DESK', 0, 0], ['LOCAL-CHAIR', 0.82, 0.38], ['LOCAL-PLANT', -0.85, -0.7], ['LOCAL-CABINET', 0.65, -0.9]]) {
    const [[asset]] = await connection.execute('SELECT id FROM furniture_assets WHERE asset_code = ? LIMIT 1', [code]);
    await connection.execute(
      `INSERT IGNORE INTO room_template_furniture (room_template_id, furniture_asset_id, position_x, position_z, is_present)
       VALUES (?, ?, ?, ?, TRUE)`, [room.id, asset.id, x, z],
    );
  }
}

async function ensureDemoStaffAccounts(pool) {
  const accounts = [
    ['admin@example.com', 'admin'],
    ['content.staff@example.com', 'product_content_staff'],
    ['order.staff@example.com', 'order_support_staff'],
  ];
  const [rows] = await pool.execute(
    `SELECT email, role, account_status FROM users WHERE email IN (?, ?, ?)`, accounts.map(([email]) => email),
  );
  if (!rows.length) {
    const { bootstrapTestAccounts } = require('../src/modules/dev/bootstrap-test-accounts');
    return bootstrapTestAccounts({ pool });
  }
  if (rows.length !== accounts.length || accounts.some(([email, role]) => (
    !rows.some((row) => row.email.toLowerCase() === email && row.role === role && row.account_status === 'active')
  ))) {
    throw new Error('Demo staff accounts already exist with different roles or partial setup; no account was modified.');
  }
  return { created: [], alreadyPresent: true };
}

async function seedDemo() {
  const pool = require('../src/config/database');
  const connection = await pool.getConnection();
  let started = false;
  try {
    await connection.beginTransaction(); started = true;
    const catalog = loadCatalog();
    const result = await seedCatalog(connection, catalog);
    await insertCommerceAndStudio(connection);
    await connection.commit(); started = false;
    const accounts = await ensureDemoStaffAccounts(pool);
    console.log(`Local demo seeded in ${demoDatabaseName}: ${result.products} products, ${result.categories} categories; ${result.newProductCount} products, ${result.newVariantCount} variants and ${result.newModelCount} Studio models added.`);
    console.log(accounts.alreadyPresent ? 'The three demo staff accounts already exist with the expected roles.' : 'The three demo staff accounts were created using the local BOOTSTRAP_*_PASSWORD values.');
    console.log('Existing product edits, stock, customer records and orders were not reset. No customer/newsletter consent data was fabricated.');
  } catch (error) {
    if (started) await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

async function main() {
  assertSafeTarget();
  loadCatalog();
  await createDatabase();
  applyMigrations();
  await seedDemo();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.code ? `Local demo preparation failed (${error.code}).` : `Local demo preparation failed safely: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { assertSafeTarget, loadCatalog };
