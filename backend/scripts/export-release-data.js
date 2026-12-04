const fs = require('node:fs');
const r = require('./release-data');

async function exportReleaseData({ db, env }) {
  if (env.DB_NAME !== 'goc_desk_qa') throw new Error('Export source must be goc_desk_qa.');
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  try {
    await r.verifySchema(db);
    const data = {};
    for (const [table, columns] of Object.entries(r.TABLES)) {
      const [rows] = await db.query(`SELECT ${columns.map((c) => `\`${c}\``).join(', ')} FROM \`${table}\` ORDER BY ${columns.includes('id') ? '`id`' : columns.slice(0, 2).map((c) => `\`${c}\``).join(', ')}`);
      data[table] = r.normalize(table, rows);
    }
    const artifact = r.seal(data);
    r.validateArtifact(artifact);
    await db.rollback();
    return artifact;
  } catch (error) { await db.rollback(); throw error; }
}
async function main() {
  require('dotenv').config({ quiet: true });
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--output') throw new Error('Usage: export-release-data.js --output <absolute-private-path.json>');
  const output = r.privatePath(args[1]);
  if (process.env.DB_NAME !== 'goc_desk_qa') throw new Error('Export source must be goc_desk_qa.');
  const db = await require('mysql2/promise').createConnection(r.connectionOptions(process.env));
  try {
    const artifact = await exportReleaseData({ db, env: process.env });
    fs.writeFileSync(output, `${JSON.stringify(artifact, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    console.log(`Exported ${Object.keys(artifact.tables).length} allowlisted configuration tables; referenced uploads: ${artifact.uploads.length}.`);
  } finally { await db.end(); }
}
if (require.main === module) main().catch((error) => r.reportFailure('Release export', error));
module.exports = { exportReleaseData };
