const r = require('./release-data');
const { inspectBootstrapDestination } = require('./import-release-data');
const ACCOUNTS = [
  { email: 'admin@example.com', fullName: 'Góc Desk Demo Admin', role: 'admin', passwordKey: 'RELEASE_ADMIN_PASSWORD' },
  { email: 'content.staff@example.com', fullName: 'Góc Desk Demo Content', role: 'product_content_staff', passwordKey: 'RELEASE_CONTENT_PASSWORD' },
  { email: 'order.staff@example.com', fullName: 'Góc Desk Demo Support', role: 'order_support_staff', passwordKey: 'RELEASE_SUPPORT_PASSWORD' },
  { email: 'studio.member.a@example.com', fullName: 'Góc Desk Demo Member A', role: 'member', passwordKey: 'RELEASE_MEMBER_A_PASSWORD' },
  { email: 'studio.member.b@example.com', fullName: 'Góc Desk Demo Member B', role: 'member', passwordKey: 'RELEASE_MEMBER_B_PASSWORD' },
];
function validatePasswords(env) {
  const passwords = ACCOUNTS.map((account) => env[account.passwordKey]);
  if (passwords.some((value) => typeof value !== 'string' || value.length < 20 || value.length > 128 || !/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value) || !/[^a-zA-Z0-9\s]/.test(value))
    || new Set(passwords).size !== passwords.length) throw new Error('Release passwords must be distinct, 20–128 characters, with upper/lowercase letters, digits and symbols.');
}
async function bootstrapReleaseAccounts({ db, env, apply = false, hashPassword }) {
  r.targetGuard(env); validatePasswords(env);
  await db.beginTransaction();
  try {
    await r.verifySchema(db);
    await inspectBootstrapDestination(db);
    if (!apply) { await db.rollback(); return { dryRun: true }; }
    const hash = hashPassword || ((password) => { const argon2 = require('argon2'); return argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 }); });
    for (const account of ACCOUNTS) {
      const passwordHash = await hash(env[account.passwordKey]);
      await db.execute(`INSERT INTO users (full_name, email, password_hash, role, account_status, email_verified_at)
        VALUES (?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)`, [account.fullName, account.email, passwordHash, account.role]);
    }
    await db.commit(); return { dryRun: false };
  } catch (error) { await db.rollback(); throw error; }
}
async function main() {
  require('dotenv').config({ path: process.env.RELEASE_ENV_FILE || undefined, quiet: true });
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) throw new Error('Usage: bootstrap-release-accounts.js [--apply]');
  r.targetGuard(process.env); validatePasswords(process.env);
  const db = await require('mysql2/promise').createConnection(r.connectionOptions(process.env));
  try {
    const result = await bootstrapReleaseAccounts({ db, env: process.env, apply: args.includes('--apply') });
    console.log(result.dryRun ? 'Account dry run passed; use --apply to create the five release demo accounts.' : 'Created five release demo accounts.');
  } finally { await db.end(); }
}
if (require.main === module) main().catch((error) => r.reportFailure('Release account bootstrap', error));
module.exports = { ACCOUNTS, validatePasswords, bootstrapReleaseAccounts };
