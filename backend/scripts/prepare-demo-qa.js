require('dotenv').config({ quiet: true });

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const mysql = require('mysql2/promise');
const argon2 = require('argon2');

const backendRoot = path.resolve(__dirname, '..');
const credentialFile = path.join(backendRoot, '.local-qa-credentials.json');
const sourceName = process.env.DB_NAME || '';
const qaName = `${sourceName}_qa`;
const accounts = [
  { fullName: 'QA Demo Member', email: 'qa.member@example.test', role: 'member' },
  { fullName: 'QA Demo Admin', email: 'qa.admin@example.test', role: 'admin' },
  { fullName: 'QA Demo Order Support', email: 'qa.support@example.test', role: 'order_support_staff' },
];

function assertIsolatedQaTarget() {
  if (process.env.NODE_ENV !== 'development') throw new Error('Run only with NODE_ENV=development.');
  if (!/^[a-zA-Z0-9_]+$/.test(sourceName) || sourceName.endsWith('_qa')) {
    throw new Error('DB_NAME must be the normal local database name; the script appends _qa.');
  }
  if (!qaName.endsWith('_qa') || qaName === sourceName) throw new Error('Refusing to use a non-isolated QA database.');
}

function readOrCreatePassword() {
  try {
    const saved = JSON.parse(fs.readFileSync(credentialFile, 'utf8'));
    if (typeof saved.password === 'string' && saved.password.length >= 24) return saved.password;
  } catch { /* Create a local-only password on first run. */ }
  const password = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(credentialFile, JSON.stringify({ database: qaName, accounts, password }, null, 2), { mode: 0o600 });
  return password;
}

async function createDatabase() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: false,
  });
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${qaName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  } finally { await connection.end(); }
}

function applyMigrations() {
  const result = spawnSync(process.execPath, ['scripts/migrate-database.js'], {
    cwd: backendRoot,
    stdio: 'inherit',
    env: { ...process.env, DB_NAME: qaName, NODE_ENV: 'development' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Migrations failed for isolated database ${qaName}.`);
}

async function seed() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: qaName, waitForConnections: true, connectionLimit: 5,
  });
  const password = readOrCreatePassword();
  try {
    await pool.execute(
      `INSERT INTO membership_tiers (code, name, description, tier_rank, qualifying_spend_threshold, benefits, is_active)
       VALUES ('QA-BASIC', 'QA Hạng thành viên', 'Hạng demo cho môi trường QA.', 1, 0, JSON_ARRAY('Theo dõi điểm thưởng'), TRUE)
       ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), benefits = VALUES(benefits), is_active = TRUE`,
    );
    const [[tier]] = await pool.execute("SELECT id FROM membership_tiers WHERE code = 'QA-BASIC' LIMIT 1");
    const passwordHashes = await Promise.all(accounts.map(() => argon2.hash(password)));
    for (const [index, account] of accounts.entries()) {
      await pool.execute(
        `INSERT INTO users (membership_tier_id, full_name, email, password_hash, role, account_status, email_verified_at)
         VALUES (?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)
         ON DUPLICATE KEY UPDATE membership_tier_id = VALUES(membership_tier_id), full_name = VALUES(full_name),
           password_hash = VALUES(password_hash), role = VALUES(role), account_status = 'active',
           email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP)`,
        [account.role === 'member' ? tier.id : null, account.fullName, account.email, passwordHashes[index], account.role],
      );
    }

    const categories = [
      ['keyboard', 'Bàn phím QA'], ['mouse', 'Chuột QA'], ['lamp', 'Đèn bàn QA'],
    ];
    for (const [slug, name] of categories) {
      await pool.execute(
        `INSERT INTO categories (name, slug, description, sort_order, status) VALUES (?, ?, ?, 0, 'active')
         ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), status = 'active'`,
        [`QA · ${name}`, slug, 'Sản phẩm tổng hợp để nghiệm thu local; không phải dữ liệu bán thật.'],
      );
    }
    await pool.execute(
      `INSERT INTO brands (name, slug, status) VALUES ('Góc Desk QA', 'qa-goc-desk', 'active')
       ON DUPLICATE KEY UPDATE name = VALUES(name), status = 'active'`,
    );
    for (const [slug, name] of [['qa-study', 'QA · Học tập'], ['qa-office', 'QA · Làm việc']]) {
      await pool.execute(
        `INSERT INTO use_cases (name, slug, description) VALUES (?, ?, 'Nhu cầu mẫu cho môi trường QA.')
         ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description)`, [name, slug],
      );
    }
    const [[brand]] = await pool.execute("SELECT id FROM brands WHERE slug = 'qa-goc-desk' LIMIT 1");
    const [[study]] = await pool.execute("SELECT id FROM use_cases WHERE slug = 'qa-study' LIMIT 1");
    const [[office]] = await pool.execute("SELECT id FROM use_cases WHERE slug = 'qa-office' LIMIT 1");
    const products = [
      { slug: 'qa-demo-keyboard', name: 'QA Demo · Bàn phím', category: 'keyboard', model: 'keyboard', price: 680000, image: 'images/product-pages/hyperone-gen-2.jpg', variantImage: 'images/product-pages/variants/hyperone-gen-2-cream.png' },
      { slug: 'qa-demo-mouse', name: 'QA Demo · Chuột', category: 'mouse', model: 'mouse', price: 349000, image: 'images/product-pages/silentium-gen-2.jpg', variantImage: 'images/product-pages/variants/silentium-gen-2-cream.png' },
      { slug: 'qa-demo-lamp', name: 'QA Demo · Đèn bàn', category: 'lamp', model: 'lamp', price: 520000, image: 'images/product-pages/nova-dl02.jpg', variantImage: 'images/product-pages/variants/nova-dl02-sage.png' },
    ];
    for (const [index, product] of products.entries()) {
      const [[category]] = await pool.execute('SELECT id FROM categories WHERE slug = ? LIMIT 1', [product.category]);
      await pool.execute(
        `INSERT INTO products (category_id, brand_id, name, slug, short_description, description, specifications, status)
         VALUES (?, ?, ?, ?, ?, ?, JSON_ARRAY(JSON_ARRAY('Dữ liệu', 'QA local')), 'active')
         ON DUPLICATE KEY UPDATE category_id = VALUES(category_id), brand_id = VALUES(brand_id), name = VALUES(name),
           short_description = VALUES(short_description), description = VALUES(description), status = 'active'`,
        [category.id, brand.id, product.name, product.slug, 'Sản phẩm mẫu để thử tìm kiếm, lọc, giỏ hàng và thanh toán.', 'Dữ liệu chỉ dùng trong database QA cô lập.'],
      );
      const [[storedProduct]] = await pool.execute('SELECT id FROM products WHERE slug = ? LIMIT 1', [product.slug]);
      const useCaseId = index === 1 ? office.id : study.id;
      await pool.execute('INSERT IGNORE INTO product_use_cases (product_id, use_case_id) VALUES (?, ?)', [storedProduct.id, useCaseId]);
      if (index === 0) await pool.execute('INSERT IGNORE INTO product_use_cases (product_id, use_case_id) VALUES (?, ?)', [storedProduct.id, office.id]);
      const sku = `QA-${product.model.toUpperCase()}-CREAM`;
      await pool.execute(
        `INSERT INTO product_variants (product_id, sku, color_name, color_hex, price, sale_price, stock_quantity, status)
         VALUES (?, ?, 'Kem', '#E7DCCB', ?, ?, 25, 'active')
         ON DUPLICATE KEY UPDATE product_id = VALUES(product_id), color_name = VALUES(color_name), color_hex = VALUES(color_hex), price = VALUES(price), sale_price = VALUES(sale_price), status = 'active'`,
        [storedProduct.id, sku, product.price, index === 0 ? 620000 : null],
      );
      const [[variant]] = await pool.execute('SELECT id FROM product_variants WHERE sku = ? LIMIT 1', [sku]);
      for (const [imageUrl, sortOrder, isPrimary] of [[product.image, 0, 1], [product.variantImage, 1, 0]]) {
        const [images] = await pool.execute(
          'SELECT id FROM product_images WHERE product_id = ? AND variant_id IS NULL AND image_url = ? LIMIT 1',
          [storedProduct.id, imageUrl],
        );
        if (!images.length) await pool.execute(
          'INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)',
          [storedProduct.id, imageUrl, product.name, sortOrder, isPrimary],
        );
      }
      const [variantImages] = await pool.execute(
        'SELECT id FROM product_images WHERE product_id = ? AND variant_id = ? LIMIT 1', [storedProduct.id, variant.id],
      );
      if (!variantImages.length) await pool.execute(
        'INSERT INTO product_images (product_id, variant_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, 0, TRUE)',
        [storedProduct.id, variant.id, product.variantImage, `${product.name} · Kem`],
      );
      await pool.execute(
        `INSERT INTO product_3d_models (product_id, renderer_type, renderer_key, width, depth, height, surface_type, is_active)
         VALUES (?, 'procedural', ?, 0.45, 0.30, 0.12, 'desk', TRUE)
         ON DUPLICATE KEY UPDATE renderer_type = VALUES(renderer_type), renderer_key = VALUES(renderer_key), is_active = TRUE`,
        [storedProduct.id, product.model],
      );
    }

    const shippingRates = [['HCMC', 'Thành phố Hồ Chí Minh', 30000], ['HANOI', 'Hà Nội', 35000], ['OTHER', 'Tỉnh thành khác', 45000]];
    for (const [code, name, fee] of shippingRates) await pool.execute(
      `INSERT INTO shipping_rates (region_code, region_name, shipping_fee, is_active, valid_from, valid_until)
       VALUES (?, ?, ?, TRUE, '2026-01-01 00:00:00', '2030-12-31 23:59:59')
       ON DUPLICATE KEY UPDATE region_name = VALUES(region_name), shipping_fee = VALUES(shipping_fee), is_active = TRUE, valid_from = VALUES(valid_from), valid_until = VALUES(valid_until)`,
      [code, name, fee],
    );
    await pool.execute(
      `INSERT INTO vouchers (code, name, description, discount_type, discount_value, minimum_order_amount, maximum_discount_amount,
         valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status)
       VALUES ('QA10', 'QA Demo · Giảm 10%', 'Voucher mẫu cho kiểm thử local.', 'percent', 10, 100000, 100000,
         '2026-01-01 00:00:00', '2030-12-31 23:59:59', 100, 3, TRUE, 'active')
       ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), discount_type = VALUES(discount_type), discount_value = VALUES(discount_value), minimum_order_amount = VALUES(minimum_order_amount), maximum_discount_amount = VALUES(maximum_discount_amount), valid_from = VALUES(valid_from), valid_until = VALUES(valid_until), status = 'active'`,
    );
    for (const [code, name, type, parameters] of [
      ['order_earn_rate', 'QA · Tích điểm đơn hàng', 'earn', { spendPerPoint: 10000 }],
      ['point_discount_value', 'QA · Giá trị điểm', 'discount', { discountPerPoint: 100 }],
      ['redemption_cap', 'QA · Giới hạn đổi điểm', 'cap', { percent: 10 }],
      ['review_bonus', 'QA · Thưởng đánh giá', 'review', { points: 5 }],
    ]) await pool.execute(
      `INSERT INTO loyalty_rules (code, name, rule_type, parameters, is_active) VALUES (?, ?, ?, CAST(? AS JSON), TRUE)
       ON DUPLICATE KEY UPDATE name = VALUES(name), rule_type = VALUES(rule_type), parameters = VALUES(parameters), is_active = TRUE`,
      [code, name, type, JSON.stringify(parameters)],
    );
    await pool.execute(
      `INSERT INTO rewards (name, description, reward_type, points_cost, is_active)
       SELECT 'QA Demo · Quyền lợi hội viên', 'Phần thưởng mẫu trong database QA.', 'benefit', 20, TRUE
       WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE name = 'QA Demo · Quyền lợi hội viên')`,
    );
    await pool.execute(
      `INSERT INTO room_templates (name, slug, description, room_config, is_active)
       VALUES ('QA Demo · Góc bàn học', 'qa-demo-study-corner', 'Phòng mẫu trong database QA.', JSON_OBJECT('width', 3, 'depth', 3, 'height', 2.6), TRUE)
       ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), is_active = TRUE`,
    );
    for (const [code, name, key, dimensions, color] of [
      ['QA-DESK', 'QA · Bàn', 'desk', { width: 1.2, depth: 0.65, height: 0.74 }, '#C79B6B'],
      ['QA-CHAIR', 'QA · Ghế', 'chair', { width: 0.55, depth: 0.55, height: 0.9 }, '#8A8A8A'],
      ['QA-PLANT', 'QA · Cây', 'plant', { width: 0.3, depth: 0.3, height: 0.6 }, '#5C8A56'],
    ]) {
      await pool.execute(
        `INSERT INTO furniture_assets (asset_code, name, furniture_type, renderer_type, renderer_key, dimensions, default_color, is_active)
         VALUES (?, ?, ?, 'procedural', ?, CAST(? AS JSON), ?, TRUE)
         ON DUPLICATE KEY UPDATE name = VALUES(name), furniture_type = VALUES(furniture_type), renderer_key = VALUES(renderer_key), dimensions = VALUES(dimensions), default_color = VALUES(default_color), is_active = TRUE`,
        [code, name, key, key, JSON.stringify(dimensions), color],
      );
    }
    const [[room]] = await pool.execute("SELECT id FROM room_templates WHERE slug = 'qa-demo-study-corner' LIMIT 1");
    const [[desk]] = await pool.execute("SELECT id FROM furniture_assets WHERE asset_code = 'QA-DESK' LIMIT 1");
    const [[chair]] = await pool.execute("SELECT id FROM furniture_assets WHERE asset_code = 'QA-CHAIR' LIMIT 1");
    await pool.execute('INSERT IGNORE INTO room_template_furniture (room_template_id, furniture_asset_id, position_x, position_z, is_present) VALUES (?, ?, 0, 0, TRUE), (?, ?, 0.8, 0.3, TRUE)', [room.id, desk.id, room.id, chair.id]);
    console.log(`Prepared isolated MySQL QA database ${qaName} with demo products, shipping, voucher, Loyalty, Studio assets, and three role accounts.`);
    console.log(`Local QA credentials are stored outside Git at ${path.relative(backendRoot, credentialFile)}.`);
  } finally { await pool.end(); }
}

async function main() {
  assertIsolatedQaTarget();
  await createDatabase();
  applyMigrations();
  await seed();
}

main().catch((error) => {
  console.error(error.message || 'Local QA preparation failed.');
  process.exitCode = 1;
});
