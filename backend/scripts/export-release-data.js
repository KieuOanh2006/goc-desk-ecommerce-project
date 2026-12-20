const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const r = require('./release-data');

const DEFAULT_SETUP_SHARE_DIRECTORY = path.resolve(__dirname, '../data/setup-shares');
const DEFAULT_PRODUCT_UPLOAD_DIRECTORY = path.resolve(__dirname, '../data/uploads');

function safeUploadFilename(url) {
  const match = /^\/?uploads\/([A-Za-z0-9][A-Za-z0-9._-]{0,199})$/.exec(url || '');
  if (!match) throw new Error('A referenced upload path is outside the supported release format.');
  return match[1];
}

function copyRequiredUploadAssets(uploads, sourceDirectory, outputDirectory) {
  const targetDirectory = outputDirectory ? path.join(outputDirectory, 'uploads') : null;
  if (uploads.length && targetDirectory) fs.mkdirSync(targetDirectory, { recursive: true });
  const manifest = [];
  for (const url of uploads) {
    const filename = safeUploadFilename(url);
    const sourcePath = path.resolve(sourceDirectory, filename);
    if (!sourcePath.startsWith(path.resolve(sourceDirectory) + path.sep) || !fs.existsSync(sourcePath)
      || fs.lstatSync(sourcePath).isSymbolicLink() || !fs.statSync(sourcePath).isFile()) {
      throw new Error('A catalog upload referenced by local data is missing or unsafe.');
    }
    const bytes = fs.readFileSync(sourcePath);
    if (targetDirectory) fs.copyFileSync(sourcePath, path.join(targetDirectory, filename), fs.constants.COPYFILE_EXCL);
    manifest.push({ path: url, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
  }
  return manifest.sort((a, b) => a.path.localeCompare(b.path));
}

async function exportReleaseData({ db, env, assetOutputDirectory }) {
  if (env.DB_NAME !== 'goc_desk_demo') throw new Error('Export source must be goc_desk_demo.');
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  try {
    await r.verifySchema(db);
    const data = {};
    for (const [table, columns] of Object.entries(r.TABLES)) {
      const [rows] = await db.query(`SELECT ${columns.map((c) => `\`${c}\``).join(', ')} FROM \`${table}\` ORDER BY ${columns.includes('id') ? '`id`' : columns.slice(0, 2).map((c) => `\`${c}\``).join(', ')}`);
      data[table] = r.normalize(table, rows);
    }
    // Do not carry local staff IDs into a different database.
    for (const row of data.articles) row.author_user_id = null;
    for (const row of data.website_contents) row.updated_by_user_id = null;
    const uploadReferences = [...new Set(Object.values(data).flat().flatMap((row) => Object.values(row).filter((value) => typeof value === 'string' && /^\/?uploads\//.test(value))))].sort();
    const uploadAssets = copyRequiredUploadAssets(uploadReferences, env.UPLOAD_DIR || DEFAULT_PRODUCT_UPLOAD_DIRECTORY, assetOutputDirectory);
    const communityShares = await exportCommunityShares({
      db,
      directory: env.SETUP_SHARE_UPLOAD_DIR || DEFAULT_SETUP_SHARE_DIRECTORY,
      assetOutputDirectory,
    });
    const artifact = r.seal(data, communityShares, uploadAssets);
    r.validateArtifact(artifact);
    await db.rollback();
    return artifact;
  } catch (error) { await db.rollback(); throw error; }
}

async function exportCommunityShares({ db, directory, assetOutputDirectory }) {
  const [rows] = await db.query(`SELECT id, public_id, scene_id, title, description, snapshot, fingerprint, image_file
    FROM setup_shares WHERE status = 'published' ORDER BY id ASC`);
  return rows.map((row) => {
    const originalName = path.basename(row.image_file || '');
    if (!originalName || originalName !== row.image_file) throw new Error('A published setup image has an invalid stored filename.');
    const sourcePath = path.resolve(directory, originalName);
    if (!sourcePath.startsWith(path.resolve(directory) + path.sep) || !fs.existsSync(sourcePath)) throw new Error('A published setup image is missing from local storage.');
    const bytes = fs.readFileSync(sourcePath);
    const imageFile = `demo-${row.public_id}.webp`;
    if (assetOutputDirectory) {
      const targetDirectory = path.join(assetOutputDirectory, 'setup-shares');
      fs.mkdirSync(targetDirectory, { recursive: true });
      fs.copyFileSync(sourcePath, path.join(targetDirectory, imageFile), fs.constants.COPYFILE_EXCL);
    }
    let snapshot = row.snapshot;
    if (typeof snapshot === 'string') snapshot = JSON.parse(snapshot);
    return {
      id: String(row.id), public_id: row.public_id, scene_id: row.scene_id, title: row.title,
      description: row.description || '', snapshot, fingerprint: row.fingerprint,
      image_file: imageFile, image_sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    };
  });
}
async function main() {
  require('dotenv').config({ quiet: true });
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--output') throw new Error('Usage: export-release-data.js --output <absolute-private-path.json>');
  const output = r.privatePath(args[1]);
  if (process.env.DB_NAME !== 'goc_desk_demo') throw new Error('Export source must be goc_desk_demo.');
  const assetOutputDirectory = `${output}.assets`;
  if (fs.existsSync(output) || fs.existsSync(assetOutputDirectory)) throw new Error('The release artifact or asset directory already exists; choose a new output path.');
  fs.mkdirSync(assetOutputDirectory);
  const db = await require('mysql2/promise').createConnection(r.connectionOptions(process.env));
  try {
    const artifact = await exportReleaseData({ db, env: process.env, assetOutputDirectory });
    fs.writeFileSync(output, `${JSON.stringify(artifact, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    console.log(`Exported ${Object.keys(artifact.tables).length} allowlisted configuration tables, ${artifact.communityShares.length} public setups and ${artifact.uploads.length} product uploads.`);
    console.log(`Private release assets staged beside the artifact: ${assetOutputDirectory}`);
  } catch (error) {
    fs.rmSync(assetOutputDirectory, { recursive: true, force: true });
    throw error;
  } finally { await db.end(); }
}
if (require.main === module) main().catch((error) => r.reportFailure('Release export', error));
module.exports = { copyRequiredUploadAssets, exportCommunityShares, exportReleaseData, safeUploadFilename };
