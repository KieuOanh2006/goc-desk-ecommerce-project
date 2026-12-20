const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../scripts/release-data');
const { exportReleaseData } = require('../scripts/export-release-data');
const { copyRequiredUploadAssets, safeUploadFilename } = require('../scripts/export-release-data');
const { RELEASE_DEMO_ACCOUNTS, importReleaseData, baselineRules, baselineRooms, validateCommunityAssets, validateUploadAssets } = require('../scripts/import-release-data');
const { bootstrapReleaseAccounts } = require('../scripts/bootstrap-release-accounts');
const env = { DB_NAME: 'goc_desk_releasecheck', CONFIRM_RELEASE_DATABASE: 'goc_desk_releasecheck',
  RELEASE_ADMIN_PASSWORD: 'Release-Admin-Example-937!', RELEASE_CONTENT_PASSWORD: 'Release-Content-Example-164!',
  RELEASE_SUPPORT_PASSWORD: 'Release-Support-Example-482!', RELEASE_MEMBER_A_PASSWORD: 'Release-Member-A-Example-816!',
  RELEASE_MEMBER_B_PASSWORD: 'Release-Member-B-Example-720!' };
function emptyData() { return Object.fromEntries(Object.keys(r.TABLES).map((name) => [name, []])); }
function fakeDb({ nonempty = false, collision = false, failInsert = false, defaults = false, ownerPresent = false, users = 'demo' } = {}) {
  const calls = [];
  return { calls,
    async query(sql) {
      calls.push(sql);
      if (sql.includes('FROM schema_migrations')) return [r.migrations()];
      if (sql.includes('information_schema.tables')) return [[...Object.keys(r.TABLES), 'users', 'orders', 'auth_sessions'].map((table_name) => ({ table_name }))];
      if (sql.includes('FROM users ORDER BY email')) return [users === 'demo' ? RELEASE_DEMO_ACCOUNTS.map(([email, role]) => ({ email, role, account_status: 'active' })) : users];
      if (sql.includes('COUNT(*)')) return [[{ count: nonempty ? 1 : 0 }]];
      if (sql.includes('FROM `loyalty_rules`') && defaults) return [baselineRules().map((row, i) => ({ id: String(i + 1), ...row }))];
      if (sql.includes('FROM `room_templates`') && defaults) return [baselineRooms()];
      return [[]];
    },
    async execute(sql, args) { calls.push({ sql, args }); if (sql.startsWith('SELECT')) return [sql.includes("role = 'member'") && ownerPresent ? [{ id: 77 }] : collision ? [{ id: 1 }] : []]; if (failInsert) throw new Error('insert failed'); return [{}]; },
    async beginTransaction() { calls.push('begin'); }, async rollback() { calls.push('rollback'); }, async commit() { calls.push('commit'); },
  };
}
test('target requires explicit confirmation and refuses local/source/QA names', () => {
  for (const name of ['goc_desk', 'goc_desk_demo', 'goc_desk_qa', 'another_qa']) assert.throws(() => r.targetGuard({ DB_NAME: name, CONFIRM_RELEASE_DATABASE: name }));
  assert.throws(() => r.targetGuard({ DB_NAME: env.DB_NAME }));
  assert.equal(r.targetGuard(env), env.DB_NAME);
  assert.throws(() => r.privatePath(require('node:path').resolve(__dirname, '../../private.json')));
});
test('artifact rejects customer tables, secret columns, corruption and missing parents', () => {
  const data = emptyData();
  assert.doesNotThrow(() => r.validateArtifact(r.seal(data)));
  assert.throws(() => r.validateArtifact(r.seal({ ...data, users: [] })), /allowlist/);
  data.brands.push({ id: '1', name: 'Brand', slug: 'brand', status: 'active', password_hash: 'secret' });
  assert.throws(() => r.validateArtifact(r.seal(data)), /allowlist/);
  const artifact = r.seal(emptyData()); artifact.tables.brands.push({});
  assert.throws(() => r.validateArtifact(artifact), /checksum/);
  const orphans = emptyData(); orphans.product_use_cases.push({ product_id: '1', use_case_id: '1' });
  assert.throws(() => r.validateArtifact(r.seal(orphans)), /foreign key/);
});
test('export uses snapshot read-only transaction and selects only safe fields', async () => {
  const db = fakeDb(); const artifact = await exportReleaseData({ db, env: { DB_NAME: 'goc_desk_demo' } });
  assert.deepEqual(Object.keys(artifact.tables), Object.keys(r.TABLES));
  assert.deepEqual(artifact.communityShares, []);
  assert.ok(db.calls.includes('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY'));
  assert.equal(db.calls.at(-1), 'rollback');
  assert.ok(db.calls.every((sql) => !/SELECT \*|FROM users|INSERT|UPDATE|DELETE/.test(sql)));
});
test('import dry-run does not insert and refuses populated destination', async () => {
  const artifact = r.seal(emptyData()), db = fakeDb({ users: [] });
  assert.deepEqual(await importReleaseData({ db, env, artifact }), { dryRun: true });
  assert.equal(db.calls.at(-1), 'rollback'); assert.ok(!db.calls.some((call) => typeof call === 'object'));
  const populated = fakeDb({ nonempty: true, users: [] });
  await assert.rejects(importReleaseData({ db: populated, env, artifact, apply: true }), /empty/);
  assert.equal(populated.calls.at(-1), 'rollback');
});
test('migration checksum mismatch prevents writes and rolls back', async () => {
  const db = fakeDb(); const query = db.query.bind(db);
  db.query = async (sql) => sql.includes('FROM schema_migrations') ? [[]] : query(sql);
  await assert.rejects(importReleaseData({ db, env, artifact: r.seal(emptyData()), apply: true }), /checksum/);
  assert.equal(db.calls.at(-1), 'rollback');
});
test('schema accepts only LF/CRLF representations of the same migration SQL', async () => {
  const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
  for (const lineEnding of ['\n', '\r\n']) {
    const ledger = r.migrations().map((migration) => {
      const sql = fs.readFileSync(path.join(__dirname, '../migrations', migration.name), 'utf8').replace(/\r\n/g, '\n').replace(/\n/g, lineEnding);
      return { ...migration, checksum: crypto.createHash('sha256').update(sql).digest('hex') };
    });
    await assert.doesNotReject(r.verifySchema({ query: async () => [ledger] }));
    ledger[0].checksum = crypto.createHash('sha256').update('altered SQL').digest('hex');
    await assert.rejects(r.verifySchema({ query: async () => [ledger] }), /checksum/);
  }
});
test('community setup exports accept only public metadata and matching preview assets', () => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gocdesk-release-assets-'));
  const bytes = Buffer.from('safe demo preview');
  const share = { id: '1', public_id: 'ec8da851-3f3e-49f8-8cd4-20cab34ab758', scene_id: 'balcony', title: 'Demo setup', description: '',
    snapshot: { sceneId: 'balcony', objects: [] }, fingerprint: 'a'.repeat(64), image_file: 'demo-ec8da851-3f3e-49f8-8cd4-20cab34ab758.webp',
    image_sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  fs.writeFileSync(path.join(directory, share.image_file), bytes);
  const artifact = r.seal(emptyData(), [share]);
  assert.equal(r.validateArtifact(artifact).communityShares.length, 1);
  assert.equal(validateCommunityAssets(artifact, directory).length, 1);
  const withIdentity = r.seal(emptyData(), [{ ...share, user_id: '10' }]);
  assert.throws(() => r.validateArtifact(withIdentity), /community setup/);
  fs.rmSync(directory, { recursive: true, force: true });
});
test('release asset staging copies only explicitly referenced upload files', () => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gocdesk-release-uploads-'));
  const source = path.join(root, 'source'), output = path.join(root, 'artifact');
  fs.mkdirSync(source); fs.mkdirSync(output);
  fs.writeFileSync(path.join(source, 'catalog.webp'), 'approved');
  assert.equal(safeUploadFilename('/uploads/catalog.webp'), 'catalog.webp');
  assert.throws(() => safeUploadFilename('/uploads/../secret.txt'), /supported release format/);
  const manifest = copyRequiredUploadAssets(['/uploads/catalog.webp'], source, output);
  assert.deepEqual(manifest, [{ path: '/uploads/catalog.webp', sha256: require('node:crypto').createHash('sha256').update('approved').digest('hex') }]);
  assert.equal(fs.readFileSync(path.join(output, 'uploads/catalog.webp'), 'utf8'), 'approved');
  assert.throws(() => copyRequiredUploadAssets(['/uploads/missing.webp'], source, output), /missing or unsafe/);
  fs.rmSync(root, { recursive: true, force: true });
});
test('product media manifest and staged bytes must match before import', async () => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gocdesk-release-product-assets-'));
  const bytes = Buffer.from('approved product preview');
  const data = emptyData();
  data.website_contents.push({ id: '1', content_key: 'hero-image', content_type: 'image', title: 'Hero', body: '', media_url: '/uploads/catalog.webp', metadata: null, status: 'published', updated_by_user_id: null });
  const artifact = r.seal(data, [], [{ path: '/uploads/catalog.webp', sha256: crypto.createHash('sha256').update(bytes).digest('hex') }]);
  assert.throws(() => r.validateArtifact({ ...artifact, uploadAssets: [] }), /checksum/);
  assert.throws(() => validateUploadAssets(artifact, directory), /missing or unsafe/);
  fs.writeFileSync(path.join(directory, 'catalog.webp'), bytes);
  assert.equal(validateUploadAssets(artifact, directory).length, 1);
  fs.writeFileSync(path.join(directory, 'catalog.webp'), 'changed');
  assert.throws(() => validateUploadAssets(artifact, directory), /does not match/);
  fs.rmSync(directory, { recursive: true, force: true });
});
test('import orders parents, binds values and rolls back a failed insert', async () => {
  const data = emptyData();
  const category = (id, parent) => Object.fromEntries(r.TABLES.categories.map((key) => [key, key === 'id' ? id : key === 'parent_category_id' ? parent : key === 'sort_order' ? 0 : 'value']));
  data.categories = [category('2', '1'), category('1', null)];
  const db = fakeDb(); await importReleaseData({ db, env, artifact: r.seal(data), apply: true });
  const inserts = db.calls.filter((call) => typeof call === 'object');
  assert.equal(inserts[0].args[0], '1'); assert.equal(inserts[1].args[0], '2'); assert.ok(inserts[0].sql.includes('VALUES (?, ?'));
  assert.equal(db.calls.at(-1), 'commit');
  const failed = fakeDb({ failInsert: true });
  await assert.rejects(importReleaseData({ db: failed, env, artifact: r.seal(data), apply: true }), /insert failed/);
  assert.equal(failed.calls.at(-1), 'rollback');
});
test('only authenticated migration-default loyalty rows can be updated', async () => {
  const data = emptyData(); data.loyalty_rules = baselineRules().map((row, i) => ({ id: String(i + 1), ...row }));
  // seal requires the same explicit column ordering as the export.
  data.loyalty_rules = r.normalize('loyalty_rules', data.loyalty_rules);
  data.room_templates = r.normalize('room_templates', baselineRooms());
  assert.equal(data.loyalty_rules.length, 4);
  assert.equal(data.room_templates.length, 3);
  const db = fakeDb({ defaults: true });
  await importReleaseData({ db, env, artifact: r.seal(data), apply: true });
  assert.equal(db.calls.filter((call) => call.sql?.startsWith('UPDATE `loyalty_rules`')).length, 4);
  assert.equal(db.calls.filter((call) => call.sql?.startsWith('UPDATE `room_templates`')).length, 3);
  const modified = fakeDb({ defaults: true }), query = modified.query.bind(modified);
  modified.query = async (sql) => {
    const result = await query(sql);
    if (sql.includes('FROM `room_templates`')) result[0][0].name = 'Existing user configuration';
    return result;
  };
  await assert.rejects(importReleaseData({ db: modified, env, artifact: r.seal(data), apply: true }), /migration defaults/);
  assert.equal(modified.calls.at(-1), 'rollback');
});
test('community setup import reassigns owners to the release demo member', async () => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gocdesk-release-assets-'));
  const bytes = Buffer.from('safe demo preview');
  const share = { id: '1', public_id: 'ec8da851-3f3e-49f8-8cd4-20cab34ab758', scene_id: 'balcony', title: 'Demo setup', description: '',
    snapshot: { sceneId: 'balcony', objects: [] }, fingerprint: 'a'.repeat(64), image_file: 'demo-ec8da851-3f3e-49f8-8cd4-20cab34ab758.webp',
    image_sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  fs.writeFileSync(path.join(directory, share.image_file), bytes);
  const db = fakeDb({ ownerPresent: true });
  await importReleaseData({ db, env, artifact: r.seal(emptyData(), [share]), apply: true, assetDirectory: directory });
  const insert = db.calls.find((call) => call.sql?.startsWith('INSERT INTO setup_shares'));
  assert.equal(insert.args[2], 77);
  assert.equal(insert.args[3], 'balcony');
  assert.equal(insert.args.at(-1), share.image_file);
  fs.rmSync(directory, { recursive: true, force: true });
});
test('bootstrap refuses weak passwords and collisions; creates five demo roles atomically', async () => {
  await assert.rejects(bootstrapReleaseAccounts({ db: fakeDb(), env: { ...env, RELEASE_ADMIN_PASSWORD: 'weak' }, apply: true }), /passwords/);
  await assert.rejects(bootstrapReleaseAccounts({ db: fakeDb(), env: { ...env, RELEASE_MEMBER_A_PASSWORD: env.RELEASE_ADMIN_PASSWORD }, apply: true }), /passwords/);
  const nonempty = fakeDb({ nonempty: true, users: [], defaults: true });
  await assert.rejects(bootstrapReleaseAccounts({ db: nonempty, env, apply: true }), /empty/);
  assert.equal(nonempty.calls.at(-1), 'rollback');
  const existingUsers = fakeDb({ users: [{ email: 'existing@example.com', role: 'member', account_status: 'active' }], defaults: true });
  await assert.rejects(bootstrapReleaseAccounts({ db: existingUsers, env, apply: true }), /fresh destination/);
  assert.equal(existingUsers.calls.at(-1), 'rollback');
  const missingDefaults = fakeDb({ users: [] });
  await assert.rejects(bootstrapReleaseAccounts({ db: missingDefaults, env, apply: true }), /defaults are incomplete/);
  assert.equal(missingDefaults.calls.at(-1), 'rollback');
  const db = fakeDb({ users: [], defaults: true });
  await bootstrapReleaseAccounts({ db, env, apply: true, hashPassword: async () => '$argon2id$test' });
  const inserts = db.calls.filter((call) => call.sql?.startsWith('INSERT'));
  assert.deepEqual(inserts.map((call) => call.args[3]), ['admin', 'product_content_staff', 'order_support_staff', 'member', 'member']);
  assert.deepEqual(inserts.map((call) => call.args[1]), ['admin@example.com', 'content.staff@example.com', 'order.staff@example.com', 'studio.member.a@example.com', 'studio.member.b@example.com']);
  assert.equal(db.calls.at(-1), 'commit');
  const failed = fakeDb({ failInsert: true, users: [], defaults: true });
  await assert.rejects(bootstrapReleaseAccounts({ db: failed, env, apply: true, hashPassword: async () => 'hash' }));
  assert.equal(failed.calls.at(-1), 'rollback');
});
