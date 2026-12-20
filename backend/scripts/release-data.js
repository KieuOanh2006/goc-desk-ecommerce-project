const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Explicit, ordered public configuration contract. No customer or staff records.
const TABLES = Object.fromEntries(Object.entries({
  membership_tiers: 'id code name description tier_rank qualifying_spend_threshold benefits is_active',
  categories: 'id parent_category_id name slug description image_url sort_order status',
  brands: 'id name slug status',
  use_cases: 'id name slug description',
  products: 'id category_id brand_id name slug short_description description specifications warranty_months status',
  product_variants: 'id product_id sku color_name color_hex price sale_price sale_starts_at sale_ends_at stock_quantity status',
  product_images: 'id product_id variant_id image_url alt_text sort_order is_primary',
  product_use_cases: 'product_id use_case_id',
  article_categories: 'id name slug description',
  articles: 'id article_category_id author_user_id title slug content_type body media_url status published_at',
  website_contents: 'id content_key content_type title body media_url metadata status updated_by_user_id',
  shipping_rates: 'id region_code region_name shipping_fee is_active valid_from valid_until',
  vouchers: 'id code name description discount_type discount_value minimum_order_amount maximum_discount_amount valid_from valid_until total_usage_limit per_user_usage_limit is_public status',
  loyalty_rules: 'id code name rule_type parameters valid_from valid_until is_active',
  rewards: 'id voucher_id name description reward_type points_cost is_active',
  room_templates: 'id name slug description room_config is_active',
  furniture_assets: 'id asset_code name furniture_type renderer_type renderer_key model_url dimensions default_color is_active',
  room_template_furniture: 'room_template_id furniture_asset_id position_x position_z rotation is_present color_hex',
  product_3d_models: 'id product_id renderer_type renderer_key model_url width depth height surface_type is_active',
}).map(([table, columns]) => [table, columns.split(' ')]));
const JSON_COLUMNS = new Set(['benefits', 'specifications', 'parameters', 'room_config', 'dimensions', 'metadata']);
const REPO = path.resolve(__dirname, '../..');
const COMMUNITY_SHARE_KEYS = ['id', 'public_id', 'scene_id', 'title', 'description', 'snapshot', 'fingerprint', 'image_file', 'image_sha256'];
function digest(value) { return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
function migrations() {
  return fs.readdirSync(path.join(__dirname, '../migrations')).filter((name) => /^\d{3}_.*\.sql$/.test(name)).sort().map((name) => ({
    version: Number(name.slice(0, 3)), name,
    checksum: crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '../migrations', name), 'utf8').replace(/\r\n/g, '\n')).digest('hex'),
  }));
}
async function verifySchema(db) {
  const [rows] = await db.query('SELECT version, name, checksum FROM schema_migrations ORDER BY version ASC');
  const expected = migrations();
  if (rows.length !== expected.length || rows.some((row, index) => {
    const migration = expected[index];
    const sql = fs.readFileSync(path.join(__dirname, '../migrations', migration.name), 'utf8').replace(/\r\n/g, '\n');
    const crlfChecksum = crypto.createHash('sha256').update(sql.replace(/\n/g, '\r\n')).digest('hex');
    return Number(row.version) !== migration.version || row.name !== migration.name || ![migration.checksum, crlfChecksum].includes(row.checksum);
  })) throw new Error('Schema migration checksum/version mismatch.');
}
function databaseName(name) {
  if (!/^[A-Za-z0-9_]+$/.test(name || '')) throw new Error('An explicit valid DB_NAME is required.');
  return name;
}
function targetGuard(env, source = 'goc_desk_demo') {
  const name = databaseName(env.DB_NAME);
  if (name.toLowerCase() === source.toLowerCase() || name.toLowerCase() === 'goc_desk' || /_qa$/i.test(name)) throw new Error('Target must be a distinct release database, never the local or QA database.');
  if (env.CONFIRM_RELEASE_DATABASE !== name) throw new Error('CONFIRM_RELEASE_DATABASE must exactly match DB_NAME.');
  return name;
}
function privatePath(filename) {
  if (!filename || !path.isAbsolute(filename)) throw new Error('An absolute artifact path outside the repository is required.');
  const resolved = path.resolve(filename);
  const parent = fs.realpathSync(path.dirname(resolved));
  const actual = path.join(parent, path.basename(resolved));
  const rel = path.relative(fs.realpathSync(REPO), actual);
  if (!rel || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel))) throw new Error('Artifact must be outside the repository.');
  if (fs.existsSync(actual) && fs.lstatSync(actual).isSymbolicLink()) throw new Error('Artifact symlinks are not supported.');
  return actual;
}
function privateDirectoryPath(directory) {
  if (!directory || !path.isAbsolute(directory)) throw new Error('An absolute private artifact directory is required.');
  const actual = fs.realpathSync(directory);
  const rel = path.relative(fs.realpathSync(REPO), actual);
  if (!rel || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel))) throw new Error('Artifact directory must be outside the repository.');
  return actual;
}
function normalize(table, rows) {
  return rows.map((row) => Object.fromEntries(TABLES[table].map((key) => {
    let value = row[key];
    if (JSON_COLUMNS.has(key) && typeof value === 'string') value = JSON.parse(value);
    return [key, value];
  })));
}
function seal(data, communityShares = [], uploadAssets = []) {
  const payload = { format: 3, sourceDatabase: 'goc_desk_demo', migrations: migrations(), tables: data,
    uploads: [...new Set(Object.values(data).flat().flatMap((row) => Object.values(row).filter((v) => typeof v === 'string' && /^\/?uploads\//.test(v))))].sort(),
    uploadAssets,
    communityShares,
    communityShareChecksum: digest(communityShares),
    tableChecksums: Object.fromEntries(Object.entries(data).map(([table, rows]) => [table, digest(rows)])),
  };
  return { ...payload, checksum: digest(payload) };
}
function validateArtifact(artifact) {
  const { checksum, ...payload } = artifact;
  if (checksum !== digest(payload) || payload.format !== 3 || payload.sourceDatabase !== 'goc_desk_demo' || digest(payload.migrations) !== digest(migrations())) throw new Error('Artifact checksum, source or schema mismatch.');
  if (digest(Object.keys(payload.tables)) !== digest(Object.keys(TABLES))) throw new Error('Artifact table allowlist mismatch.');
  if (!Array.isArray(payload.communityShares) || payload.communityShareChecksum !== digest(payload.communityShares)) throw new Error('Artifact community setup checksum mismatch.');
  if (!Array.isArray(payload.uploadAssets) || digest(payload.uploadAssets.map((asset) => asset?.path).sort()) !== digest(payload.uploads)) throw new Error('Artifact product media manifest mismatch.');
  const uploadAssetPaths = new Set();
  for (const asset of payload.uploadAssets) {
    const filename = typeof asset?.path === 'string'
      ? asset.path.startsWith('/uploads/') ? asset.path.slice('/uploads/'.length)
        : asset.path.startsWith('uploads/') ? asset.path.slice('uploads/'.length) : ''
      : '';
    if (!asset || Object.keys(asset).sort().join(',') !== 'path,sha256'
      || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(filename)
      || !/^[a-f0-9]{64}$/.test(asset.sha256) || uploadAssetPaths.has(asset.path)) throw new Error('Artifact product media manifest mismatch.');
    uploadAssetPaths.add(asset.path);
  }
  for (const [table, columns] of Object.entries(TABLES)) {
    const rows = payload.tables[table];
    if (!Array.isArray(rows) || payload.tableChecksums[table] !== digest(rows)) throw new Error('Artifact table checksum mismatch.');
    for (const row of rows) {
      if (!row || digest(Object.keys(row)) !== digest(columns) || columns.some((key) => row[key] === undefined)) throw new Error('Artifact column allowlist mismatch.');
      for (const [key, value] of Object.entries(row)) {
        if (!JSON_COLUMNS.has(key) && value !== null && !['string', 'number', 'boolean'].includes(typeof value)) throw new Error('Unsupported artifact value.');
      }
    }
  }
  const references = {
    categories: { parent_category_id: 'categories' }, products: { category_id: 'categories', brand_id: 'brands' },
    product_variants: { product_id: 'products' }, product_images: { product_id: 'products', variant_id: 'product_variants' },
    product_use_cases: { product_id: 'products', use_case_id: 'use_cases' }, rewards: { voucher_id: 'vouchers' },
    articles: { article_category_id: 'article_categories' },
    room_template_furniture: { room_template_id: 'room_templates', furniture_asset_id: 'furniture_assets' }, product_3d_models: { product_id: 'products' },
  };
  for (const [table, columns] of Object.entries(TABLES)) {
    const keys = new Set();
    for (const row of payload.tables[table]) {
      const key = columns.includes('id') ? String(row.id) : columns.slice(0, 2).map((column) => String(row[column])).join(':');
      if (keys.has(key)) throw new Error('Duplicate artifact primary key.');
      keys.add(key);
      if (columns.includes('id') && !/^[1-9]\d*$/.test(String(row.id))) throw new Error('Invalid artifact primary key.');
      for (const [column, parent] of Object.entries(references[table] || {})) {
        if (row[column] !== null && !payload.tables[parent].some((candidate) => String(candidate.id) === String(row[column]))) throw new Error('Artifact foreign key references missing configuration.');
      }
      if (table === 'product_images' && row.variant_id !== null && !payload.tables.product_variants.some((v) => String(v.id) === String(row.variant_id) && String(v.product_id) === String(row.product_id))) throw new Error('Product image variant belongs to another product.');
    }
    orderedRows(table, payload.tables[table]);
  }
  const shareIds = new Set();
  const sharePublicIds = new Set();
  for (const share of payload.communityShares) {
    if (!share || digest(Object.keys(share)) !== digest(COMMUNITY_SHARE_KEYS)
      || !/^[1-9]\d*$/.test(String(share.id))
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(share.public_id)
      || !['bedroom', 'window', 'balcony'].includes(share.scene_id)
      || typeof share.title !== 'string' || !share.title.trim() || share.title.length > 140
      || typeof share.description !== 'string' || share.description.length > 1000
      || !share.snapshot || typeof share.snapshot !== 'object' || Array.isArray(share.snapshot)
      || !/^[a-f0-9]{64}$/.test(share.fingerprint)
      || !/^demo-[0-9a-f-]{36}\.webp$/.test(share.image_file)
      || !/^[a-f0-9]{64}$/.test(share.image_sha256)) throw new Error('Artifact community setup allowlist or value mismatch.');
    if (shareIds.has(String(share.id)) || sharePublicIds.has(share.public_id)) throw new Error('Duplicate community setup ID.');
    shareIds.add(String(share.id)); sharePublicIds.add(share.public_id);
  }
  return payload;
}
function orderedRows(table, rows) {
  if (table !== 'categories') return rows;
  const pending = [...rows], ordered = [], seen = new Set();
  while (pending.length) {
    const index = pending.findIndex((r) => r.parent_category_id === null || seen.has(String(r.parent_category_id)));
    if (index < 0) throw new Error('Category parent is missing or cyclic.');
    const [row] = pending.splice(index, 1); ordered.push(row); seen.add(String(row.id));
  }
  return ordered;
}
function connectionOptions(env) {
  return { host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER, password: env.DB_PASSWORD,
    database: databaseName(env.DB_NAME), dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, multipleStatements: false };
}
function reportFailure(label, error) {
  // Driver errors may embed SQL parameter values, including passwords.
  console.error(`${label} failed. ${error.code ? 'Database or filesystem operation rejected.' : error.message}`);
  process.exitCode = 1;
}
module.exports = { TABLES, JSON_COLUMNS, COMMUNITY_SHARE_KEYS, digest, migrations, verifySchema, databaseName, targetGuard, privatePath, privateDirectoryPath, normalize, seal, validateArtifact, orderedRows, connectionOptions, reportFailure };
