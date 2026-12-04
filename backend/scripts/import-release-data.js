const fs = require('node:fs');
const path = require('node:path');
const r = require('./release-data');

function baselineRules() {
  const sql = ['002_commerce_rules_and_ledgers.sql', '009_verified_product_reviews.sql'].map((name) => fs.readFileSync(path.join(__dirname, '../migrations', name), 'utf8')).join('\n');
  return [...sql.matchAll(/\('([^']+)', '([^']+)', '([^']+)', JSON_OBJECT\('([^']+)', (\d+)\), TRUE\)/g)].map((m) => ({ code: m[1], name: m[2], rule_type: m[3], parameters: { [m[4]]: Number(m[5]) }, valid_from: null, valid_until: null, is_active: 1 }));
}
function baselineRooms() {
  const sql = fs.readFileSync(path.join(__dirname, '../migrations/003_saved_studio_and_support_chat.sql'), 'utf8');
  return [...sql.matchAll(/\('([^']+)', '([^']+)', '([^']+)', JSON_OBJECT\('source', 'studio-presets'\), TRUE\)/g)].map((m, index) => ({ id: String(index + 1), name: m[1], slug: m[2], description: m[3], room_config: { source: 'studio-presets' }, is_active: 1 }));
}
async function inspectDestination(db, data) {
  const [tables] = await db.query('SELECT TABLE_NAME AS table_name FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = \'BASE TABLE\'');
  const knownTables = new Set(r.migrations().flatMap((migration) => [...fs.readFileSync(path.join(__dirname, '../migrations', migration.name), 'utf8').matchAll(/CREATE TABLE (\w+)/g)].map((match) => match[1])));
  const existing = { loyalty_rules: [], room_templates: [] };
  for (const { table_name: table } of tables) {
    if (table === 'schema_migrations') continue;
    if (!knownTables.has(table)) throw new Error('Unknown destination table; use a fresh migrated database.');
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
    } else {
      const [[row]] = await db.query(`SELECT COUNT(*) AS count FROM \`${table}\``);
      if (Number(row.count) !== 0) throw new Error('Destination business tables must be empty.');
    }
  }
  return existing;
}
async function importReleaseData({ db, env, artifact, apply = false }) {
  const data = r.validateArtifact(artifact).tables;
  r.targetGuard(env, artifact.sourceDatabase);
  for (const [table, rows] of Object.entries(data)) r.orderedRows(table, rows);
  await db.beginTransaction();
  try {
    await r.verifySchema(db);
    const baseline = await inspectDestination(db, data);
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
    await db.commit(); return { dryRun: false };
  } catch (error) { await db.rollback(); throw error; }
}
async function main() {
  require('dotenv').config({ quiet: true });
  const args = process.argv.slice(2);
  if (![2, 3].includes(args.length) || args[0] !== '--input' || (args.length === 3 && args[2] !== '--apply')) throw new Error('Usage: import-release-data.js --input <absolute-private-path.json> [--apply]');
  const artifact = JSON.parse(fs.readFileSync(r.privatePath(args[1]), 'utf8'));
  r.validateArtifact(artifact); r.targetGuard(process.env, artifact.sourceDatabase);
  const db = await require('mysql2/promise').createConnection(r.connectionOptions(process.env));
  try {
    const result = await importReleaseData({ db, env: process.env, artifact, apply: args.includes('--apply') });
    console.log(result.dryRun ? 'Dry run passed; no rows inserted. Use --apply to import.' : 'Release catalog/configuration imported.');
  } finally { await db.end(); }
}
if (require.main === module) main().catch((error) => r.reportFailure('Release import', error));
module.exports = { baselineRules, baselineRooms, inspectDestination, importReleaseData };
