const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const r = require('./release-data');

const DEFAULT_SETUP_SHARE_ASSETS = path.resolve(__dirname, '../release-assets/setup-shares');
const RELEASE_DEMO_ACCOUNTS = [
  ['admin@example.com', 'admin'],
  ['content.staff@example.com', 'product_content_staff'],
  ['order.staff@example.com', 'order_support_staff'],
  ['studio.member.a@example.com', 'member'],
  ['studio.member.b@example.com', 'member'],
];

function validateCommunityAssets(artifact, directory = DEFAULT_SETUP_SHARE_ASSETS) {
  const files = [];
  for (const share of artifact.communityShares) {
    const filename = share.image_file;
    const fullPath = path.resolve(directory, filename);
    if (!fullPath.startsWith(path.resolve(directory) + path.sep)) throw new Error('A community setup asset path is invalid.');
    let bytes;
    try {
      if (fs.lstatSync(fullPath).isSymbolicLink() || !fs.statSync(fullPath).isFile()) throw new Error();
      bytes = fs.readFileSync(fullPath);
    } catch { throw new Error('A packaged community setup preview is missing or unsafe.'); }
    const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
    if (checksum !== share.image_sha256) throw new Error('A packaged community setup preview does not match the local data snapshot.');
    files.push({ filename, fullPath });
  }
  return files;
}

function validateUploadAssets(artifact, directory) {
  if (!artifact.uploadAssets.length) return [];
  const root = path.resolve(directory);
  const files = [];
  for (const asset of artifact.uploadAssets) {
    const filename = asset.path.startsWith('/uploads/') ? asset.path.slice('/uploads/'.length)
      : asset.path.startsWith('uploads/') ? asset.path.slice('uploads/'.length) : '';
    const fullPath = path.resolve(root, filename);
    if (!filename || !fullPath.startsWith(`${root}${path.sep}`)) throw new Error('A product media asset path is invalid.');
    let bytes;
    try {
      if (fs.lstatSync(fullPath).isSymbolicLink() || !fs.statSync(fullPath).isFile()) throw new Error();
      bytes = fs.readFileSync(fullPath);
    } catch { throw new Error('A packaged product image is missing or unsafe.'); }
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== asset.sha256) throw new Error('A packaged product image does not match the local data snapshot.');
    files.push({ path: asset.path, filename, fullPath });
  }
  return files;
}

function baselineRules() {
  const sql = ['002_commerce_rules_and_ledgers.sql', '009_verified_product_reviews.sql'].map((name) => fs.readFileSync(path.join(__dirname, '../migrations', name), 'utf8')).join('\n');
  return [...sql.matchAll(/\('([^']+)', '([^']+)', '([^']+)', JSON_OBJECT\('([^']+)', (\d+)\), TRUE\)/g)].map((m) => ({ code: m[1], name: m[2], rule_type: m[3], parameters: { [m[4]]: Number(m[5]) }, valid_from: null, valid_until: null, is_active: 1 }));
}
function baselineRooms() {
  const sql = fs.readFileSync(path.join(__dirname, '../migrations/003_saved_studio_and_support_chat.sql'), 'utf8');
  return [...sql.matchAll(/\('([^']+)', '([^']+)', '([^']+)', JSON_OBJECT\('source', 'studio-presets'\), TRUE\)/g)].map((m, index) => ({ id: String(index + 1), name: m[1], slug: m[2], description: m[3], room_config: { source: 'studio-presets' }, is_active: 1 }));
}
async function inspectDestination(db, data, { allowEmptyUsers = false, requireBaselineRows = false } = {}) {
  const [tables] = await db.query('SELECT TABLE_NAME AS table_name FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = \'BASE TABLE\'');
  const knownTables = new Set(r.migrations().flatMap((migration) => [...fs.readFileSync(path.join(__dirname, '../migrations', migration.name), 'utf8').matchAll(/CREATE TABLE (\w+)/g)].map((match) => match[1])));
  const existing = { loyalty_rules: [], room_templates: [] };
  for (const { table_name: table } of tables) {
    if (table === 'schema_migrations') continue;
    if (!knownTables.has(table)) throw new Error('Unknown destination table; use a fresh migrated database.');
    if (table === 'users') {
      const [rows] = await db.query('SELECT email, role, account_status FROM users ORDER BY email');
      if (allowEmptyUsers ? rows.length !== 0 : rows.length !== RELEASE_DEMO_ACCOUNTS.length || RELEASE_DEMO_ACCOUNTS.some(([email, role]) => (
        !rows.some((row) => row.email === email && row.role === role && row.account_status === 'active')
      ))) throw new Error(allowEmptyUsers ? 'Release accounts require a fresh destination with no existing users.' : 'Destination may contain only the five active release demo accounts before data import.');
      continue;
    }
    if (table === 'loyalty_rules' || table === 'room_templates') {
      const [rows] = await db.query(`SELECT ${r.TABLES[table].map((c) => `\`${c}\``).join(', ')} FROM \`${table}\``);
      for (const row of r.normalize(table, rows)) {
        const key = table === 'loyalty_rules' ? 'code' : 'slug';
        const expected = (table === 'loyalty_rules' ? baselineRules() : baselineRooms()).find((rule) => rule[key] === row[key]);
        if (!expected || Object.entries(expected).some(([field, value]) => r.digest(field === 'id' ? String(row[field]) : row[field]) !== r.digest(value))) throw new Error('Destination configuration differs from migration defaults.');
        const imported = data[table].find((rule) => rule[key] === row[key]);
        if (!imported || (table === 'room_templates' && String(imported.id) !== String(row.id))) throw new Error('Artifact baseline configuration is missing or its room IDs differ.');
        existing[table].push(row);
      }
      if (requireBaselineRows) {
        const expectedRows = table === 'loyalty_rules' ? baselineRules() : baselineRooms();
        if (rows.length !== expectedRows.length) throw new Error('Destination migration defaults are incomplete before account bootstrap.');
      }
    } else {
      const [[row]] = await db.query(`SELECT COUNT(*) AS count FROM \`${table}\``);
      if (Number(row.count) !== 0) throw new Error('Destination business tables must be empty.');
    }
  }
  return existing;
}

async function inspectBootstrapDestination(db) {
  const data = Object.fromEntries(Object.keys(r.TABLES).map((table) => [table, []]));
  data.loyalty_rules = baselineRules().map((row, index) => ({ id: String(index + 1), ...row }));
  data.room_templates = baselineRooms();
  return inspectDestination(db, data, { allowEmptyUsers: true, requireBaselineRows: true });
}
async function importReleaseData({ db, env, artifact, apply = false, assetDirectory = DEFAULT_SETUP_SHARE_ASSETS,
  uploadAssetDirectory = path.resolve(__dirname, '../release-assets/uploads') }) {
  const payload = r.validateArtifact(artifact);
  const data = payload.tables;
  validateCommunityAssets(payload, assetDirectory);
  validateUploadAssets(payload, uploadAssetDirectory);
  r.targetGuard(env, artifact.sourceDatabase);
  for (const [table, rows] of Object.entries(data)) r.orderedRows(table, rows);
  await db.beginTransaction();
  try {
    await r.verifySchema(db);
    const baseline = await inspectDestination(db, data, { allowEmptyUsers: !apply });
    if (!apply) { await db.rollback(); return { dryRun: true }; }
    for (const [table, columns] of Object.entries(r.TABLES)) {
      for (const row of r.orderedRows(table, data[table])) {
        const existing = baseline[table]?.find((rule) => table === 'loyalty_rules' ? rule.code === row.code : rule.slug === row.slug);
        const fields = existing ? columns.filter((key) => key !== 'id') : columns;
        const values = fields.map((key) => r.JSON_COLUMNS.has(key) && row[key] !== null ? JSON.stringify(row[key]) : row[key]);
        if (existing) {
          await db.execute(`UPDATE \`${table}\` SET ${fields.map((key) => `\`${key}\` = ?`).join(', ')} WHERE id = ?`, [...values, existing.id]);
        } else {
          await db.execute(`INSERT INTO \`${table}\` (${fields.map((key) => `\`${key}\``).join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, values);
        }
      }
    }
    if (payload.communityShares.length) {
      const [owners] = await db.execute("SELECT id FROM users WHERE email = ? AND role = 'member' AND account_status = 'active' LIMIT 1", ['studio.member.a@example.com']);
      if (!owners[0]) throw new Error('The release Member A account must exist before importing public setup examples.');
      for (const share of payload.communityShares) {
        await db.execute(`INSERT INTO setup_shares
          (id, public_id, user_id, source_setup_id, scene_id, title, description, author_name, snapshot, fingerprint, image_file, status)
          VALUES (?, ?, ?, NULL, ?, ?, ?, 'Thành viên demo', CAST(? AS JSON), ?, ?, 'published')`,
        [share.id, share.public_id, owners[0].id, share.scene_id, share.title, share.description,
          JSON.stringify(share.snapshot), share.fingerprint, share.image_file]);
      }
    }
    await db.commit(); return { dryRun: false };
  } catch (error) { await db.rollback(); throw error; }
}
async function main() {
  require('dotenv').config({ path: process.env.RELEASE_ENV_FILE || undefined, quiet: true });
  const args = process.argv.slice(2);
  const inputIndex = args.indexOf('--input');
  const assetsIndex = args.indexOf('--assets');
  const apply = args.includes('--apply');
  if (inputIndex < 0 || assetsIndex < 0 || inputIndex + 1 >= args.length || assetsIndex + 1 >= args.length
    || args.some((arg, index) => !['--input', '--assets', '--apply'].includes(arg) && index !== inputIndex + 1 && index !== assetsIndex + 1)
    || args.filter((arg) => arg === '--input').length !== 1 || args.filter((arg) => arg === '--assets').length !== 1) {
    throw new Error('Usage: import-release-data.js --input <absolute-private-path.json> --assets <absolute-private-assets-directory> [--apply]');
  }
  const inputPath = r.privatePath(args[inputIndex + 1]);
  const assetsDirectory = r.privateDirectoryPath(args[assetsIndex + 1]);
  const artifact = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  r.validateArtifact(artifact); r.targetGuard(process.env, artifact.sourceDatabase);
  const db = await require('mysql2/promise').createConnection(r.connectionOptions(process.env));
  try {
    const result = await importReleaseData({ db, env: process.env, artifact, apply,
      assetDirectory: path.join(assetsDirectory, 'setup-shares'), uploadAssetDirectory: path.join(assetsDirectory, 'uploads') });
    console.log(result.dryRun ? 'Dry run passed; no rows inserted. Use --apply to import.' : 'Release demo data imported.');
  } finally { await db.end(); }
}
if (require.main === module) main().catch((error) => r.reportFailure('Release import', error));
module.exports = { RELEASE_DEMO_ACCOUNTS, baselineRules, baselineRooms, inspectDestination, inspectBootstrapDestination,
  validateCommunityAssets, validateUploadAssets, importReleaseData };
