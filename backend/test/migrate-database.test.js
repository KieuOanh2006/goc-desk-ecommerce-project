const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  applyMembershipTierDescriptionMigration,
  applySupportMessageCursorIndex,
  applyVerifiedReviewMigration,
  applyVnpaySandboxMigration,
  getMigrations,
  runMigrations,
  validateMigrations,
} = require('../scripts/migrate-database');

const migrations = [
  { version: 1, name: '001_initial_schema.sql', checksum: 'a'.repeat(64), sql: 'CREATE TABLE products (id INT);' },
  { version: 2, name: '002_add_content.sql', checksum: 'b'.repeat(64), sql: 'CREATE TABLE articles (id INT);' },
];

class FakeConnection {
  constructor({ tables = [], applied = [], lock = 1, failOnMigration = '' } = {}) {
    this.tables = [...tables];
    this.applied = [...applied];
    this.lock = lock;
    this.failOnMigration = failOnMigration;
    this.released = false;
    this.queries = [];
  }

  async query(sql, params = []) {
    this.queries.push({ sql, params });
    if (sql.includes('GET_LOCK')) return [[{ acquired: this.lock }], []];
    if (sql.includes('information_schema.tables')) {
      return [this.tables.map((tableName) => ({ tableName })), []];
    }
    if (sql.startsWith('CREATE TABLE schema_migrations')) {
      this.tables.push('schema_migrations');
      return [{ affectedRows: 0 }, []];
    }
    if (sql.startsWith('SELECT version, name, checksum FROM schema_migrations')) {
      return [this.applied, []];
    }
    if (sql.startsWith('INSERT INTO schema_migrations')) {
      this.applied.push({ version: params[0], name: params[1], checksum: params[2] });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('RELEASE_LOCK')) {
      this.released = true;
      return [[{ released: 1 }], []];
    }
    if (sql.startsWith('CREATE TABLE')) {
      if (sql === this.failOnMigration) throw new Error('migration SQL failed');
      this.tables.push(sql.match(/CREATE TABLE (\w+)/)[1]);
      return [{ affectedRows: 0 }, []];
    }
    throw new Error(`Unexpected SQL in migration test: ${sql}`);
  }
}

test('migration versions must be consecutive and non-empty', () => {
  assert.doesNotThrow(() => validateMigrations(migrations));
  assert.throws(() => validateMigrations([]), /start at version 001/);
  assert.throws(() => validateMigrations([migrations[0], { ...migrations[1], version: 3 }]), /consecutive/);
  assert.throws(() => validateMigrations([{ ...migrations[0], sql: '  ' }]), /empty/);
});

test('migration checksums treat LF and CRLF source files as the same SQL', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gocdesk-migrations-'));
  const file = path.join(directory, '001_test_schema.sql');
  const lfSql = 'CREATE TABLE sample (id INT);\n';
  try {
    fs.writeFileSync(file, lfSql.replace(/\n/g, '\r\n'));
    const crlfMigration = getMigrations(directory)[0];
    assert.equal(crlfMigration.sql, lfSql);
    assert.equal(crlfMigration.checksum, crypto.createHash('sha256').update(lfSql).digest('hex'));
    assert.equal(crlfMigration.checksumVariants.length, 1);

    fs.writeFileSync(file, lfSql);
    const lfMigration = getMigrations(directory)[0];
    assert.equal(lfMigration.checksum, crlfMigration.checksum);
    assert.deepEqual(lfMigration.checksumVariants, crlfMigration.checksumVariants);

    const legacyWindowsLedger = new FakeConnection({
      tables: ['schema_migrations', 'sample'],
      applied: [{
        version: crlfMigration.version, name: crlfMigration.name,
        checksum: crlfMigration.checksumVariants[0],
      }],
    });
    assert.deepEqual(
      await runMigrations({ connection: legacyWindowsLedger, databaseName: 'goc_desk', migrations: [lfMigration], logger: { log() {} } }),
      { appliedCount: 0, currentVersion: 1 },
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('project migrations preserve numbered schema history and include the approved commerce and support rules', () => {
  const projectMigrations = getMigrations();
  assert.deepEqual(projectMigrations.map((migration) => migration.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  assert.equal(new Set(projectMigrations.map((migration) => migration.checksum)).size, 16);
  assert.match(projectMigrations[1].sql, /order_earn_rate_snapshot BIGINT UNSIGNED NOT NULL DEFAULT 10000/);
  assert.match(projectMigrations[1].sql, /INSERT IGNORE INTO loyalty_rules/);
  assert.match(projectMigrations[2].sql, /CREATE TABLE support_conversations/);
  assert.match(projectMigrations[2].sql, /CREATE TABLE support_messages/);
  assert.match(projectMigrations[2].sql, /workspace_state JSON/);
  assert.match(projectMigrations[3].sql, /CREATE TABLE checkout_quotes/);
  assert.match(projectMigrations[3].sql, /uq_orders_user_idempotency/);
  assert.match(projectMigrations[4].sql, /CREATE TABLE customer_favorites/);
  assert.match(projectMigrations[4].sql, /uq_support_message_idempotency/);
  assert.match(projectMigrations[5].sql, /uq_support_requests_idempotency/);
  assert.match(projectMigrations[5].sql, /privacy_consent_at/);
  assert.match(projectMigrations[6].sql, /CREATE TABLE order_confirmation_email_outbox/);
  assert.match(projectMigrations[6].sql, /uq_order_confirmation_email_outbox_order/);
  assert.match(projectMigrations[6].sql, /REFERENCES orders \(id\) ON DELETE RESTRICT/);
  assert.doesNotMatch(projectMigrations[6].sql, /\b(?:ALTER TABLE|DROP TABLE|DELETE FROM|UPDATE users)\b/i);
  assert.match(projectMigrations[7].sql, /CREATE TABLE product_stock_movements/);
  assert.match(projectMigrations[7].sql, /REFERENCES product_variants \(id\) ON DELETE RESTRICT/);
  assert.match(projectMigrations[8].sql, /purchase_verified BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(projectMigrations[8].sql, /uq_point_transactions_review_type/);
  assert.match(projectMigrations[8].sql, /JSON_OBJECT\('points', 5\)/);
  assert.match(projectMigrations[9].sql, /ix_support_messages_conversation_id \(conversation_id, id\)/);
  assert.match(projectMigrations[10].sql, /payment_status VARCHAR\(24\)/);
  assert.match(projectMigrations[10].sql, /merchant_reference/);
  assert.match(projectMigrations[11].sql, /membership_tiers/);
  assert.match(projectMigrations[11].sql, /description VARCHAR\(500\)/);
  assert.match(projectMigrations[12].sql, /ALTER TABLE user_addresses[\s\S]*MODIFY COLUMN district VARCHAR\(100\) NULL/);
  assert.match(projectMigrations[12].sql, /ALTER TABLE orders[\s\S]*MODIFY COLUMN shipping_district VARCHAR\(100\) NULL/);
  assert.equal(projectMigrations[13].name, '014_product_warranties.sql');
  assert.match(projectMigrations[13].sql, /ALTER TABLE products[\s\S]*ADD COLUMN warranty_months SMALLINT UNSIGNED NOT NULL DEFAULT 12/);
  assert.match(projectMigrations[13].sql, /ALTER TABLE order_items[\s\S]*warranty_months_snapshot SMALLINT UNSIGNED NOT NULL DEFAULT 12/);
  assert.match(projectMigrations[13].sql, /CREATE TABLE order_item_serials/);
  assert.match(projectMigrations[13].sql, /UNIQUE KEY uq_order_item_serials_serial \(serial_number\)/);
  assert.equal(projectMigrations[14].name, '015_newsletter_management.sql');
  assert.match(projectMigrations[14].sql, /confirmation_token_hash CHAR\(64\)/);
  assert.match(projectMigrations[14].sql, /UPDATE newsletter_subscriptions SET status = 'unverified', subscribed_at = NULL WHERE status = 'subscribed'/);
  assert.match(projectMigrations[14].sql, /CREATE TABLE newsletter_unsubscribe_tokens/);
  assert.match(projectMigrations[14].sql, /CREATE TABLE newsletter_campaigns/);
  assert.match(projectMigrations[14].sql, /CREATE TABLE newsletter_campaign_recipients/);
});

test('migration runner applies migrations once and reports the current version', async () => {
  const connection = new FakeConnection();
  const logs = [];
  const first = await runMigrations({ connection, databaseName: 'goc_desk', migrations, logger: { log: (message) => logs.push(message) } });
  assert.deepEqual(first, { appliedCount: 2, currentVersion: 2 });
  assert.deepEqual(connection.applied.map(({ version }) => version), [1, 2]);
  assert.equal(connection.released, true);

  connection.released = false;
  const second = await runMigrations({ connection, databaseName: 'goc_desk', migrations, logger: { log: (message) => logs.push(message) } });
  assert.deepEqual(second, { appliedCount: 0, currentVersion: 2 });
  assert.equal(logs.at(-1), 'Database schema is up to date.');
  assert.equal(connection.released, true);
});

test('migration runner refuses an existing unmanaged database and releases the lock', async () => {
  const connection = new FakeConnection({ tables: ['users', 'products'] });
  await assert.rejects(runMigrations({ connection, databaseName: 'goc_desk', migrations }), /existing tables without migration history/);
  assert.equal(connection.released, true);
});

test('migration runner refuses an empty ledger beside application tables', async () => {
  const connection = new FakeConnection({ tables: ['schema_migrations', 'users'] });
  await assert.rejects(runMigrations({ connection, databaseName: 'goc_desk', migrations }), /ledger is empty but application tables exist/);
  assert.equal(connection.released, true);
});

test('migration runner refuses changed history and lock contention', async () => {
  const changedHistory = new FakeConnection({
    tables: ['schema_migrations', 'products'],
    applied: [{ version: 1, name: '001_initial_schema.sql', checksum: 'c'.repeat(64) }],
  });
  await assert.rejects(runMigrations({ connection: changedHistory, databaseName: 'goc_desk', migrations }), /does not match version 1/);
  assert.equal(changedHistory.released, true);

  const locked = new FakeConnection({ lock: 0 });
  await assert.rejects(runMigrations({ connection: locked, databaseName: 'goc_desk', migrations }), /Could not acquire/);
  assert.equal(locked.released, false);
});

test('migration runner releases the lock if applying SQL fails', async () => {
  const connection = new FakeConnection({ failOnMigration: migrations[1].sql });
  await assert.rejects(runMigrations({ connection, databaseName: 'goc_desk', migrations }), /migration SQL failed/);
  assert.equal(connection.released, true);
});

test('migration runner validates database name before acquiring a connection lock', async () => {
  const connection = new FakeConnection();
  await assert.rejects(runMigrations({ connection, databaseName: 'goc-desk; DROP TABLE users', migrations }), /valid MySQL database name/);
  assert.equal(connection.queries.length, 0);
});

test('verified review migration resumes safely when DDL stopped partway through', async () => {
  const columns = new Set(['product_reviews.order_item_id', 'product_reviews.purchase_verified', 'point_transactions.review_id']);
  const indexes = new Set(['product_reviews.ix_product_reviews_purchase']);
  const foreignKeys = new Set(['product_reviews.fk_product_reviews_order_item']);
  const statements = [];
  const connection = {
    async query(sql, params = []) {
      if (sql.includes('information_schema.columns')) return [[...(columns.has(`${params[1]}.${params[2]}`) ? [{ name: params[2] }] : [])]];
      if (sql.includes('information_schema.statistics')) return [[...(indexes.has(`${params[1]}.${params[2]}`) ? [{ name: params[2] }] : [])]];
      if (sql.includes('information_schema.table_constraints')) return [[...(foreignKeys.has(`${params[1]}.${params[2]}`) ? [{ name: params[2] }] : [])]];
      statements.push(sql);
      const addedColumn = sql.match(/ALTER TABLE (\w+) ADD COLUMN (\w+)/);
      if (addedColumn) {
        const key = `${addedColumn[1]}.${addedColumn[2]}`;
        if (columns.has(key)) throw new Error(`duplicate column ${key}`);
        columns.add(key);
      }
      const addedIndex = sql.match(/ALTER TABLE (\w+) ADD (?:UNIQUE )?KEY (\w+)/);
      if (addedIndex) indexes.add(`${addedIndex[1]}.${addedIndex[2]}`);
      const addedForeignKey = sql.match(/ADD CONSTRAINT (\w+) FOREIGN KEY/);
      if (addedForeignKey) {
        const tableName = sql.match(/ALTER TABLE (\w+)/)[1];
        foreignKeys.add(`${tableName}.${addedForeignKey[1]}`);
      }
      return [{ affectedRows: 1 }];
    },
  };

  await applyVerifiedReviewMigration(connection, 'goc_desk');
  const ddlCount = statements.filter((sql) => /^ALTER TABLE/.test(sql)).length;
  await applyVerifiedReviewMigration(connection, 'goc_desk');
  assert.equal(statements.filter((sql) => /^ALTER TABLE/.test(sql)).length, ddlCount);
  assert.equal(statements.filter((sql) => /^UPDATE product_reviews/.test(sql)).length, 2);
  assert.equal(statements.filter((sql) => /^INSERT IGNORE INTO loyalty_rules/.test(sql)).length, 2);
});

test('support message cursor index migration skips an index that already exists', async () => {
  let hasCursorIndex = false;
  let indexAdds = 0;
  const connection = {
    async query(sql) {
      if (sql.includes('information_schema.statistics')) return [[...(hasCursorIndex ? [{ name: 'ix_support_messages_conversation_id' }] : [])]];
      if (sql.startsWith('ALTER TABLE support_messages ADD KEY')) { hasCursorIndex = true; indexAdds += 1; }
      return [{ affectedRows: 1 }];
    },
  };
  await applySupportMessageCursorIndex(connection, 'goc_desk');
  await applySupportMessageCursorIndex(connection, 'goc_desk');
  assert.equal(indexAdds, 1);
});

test('VNPAY migration resumes safely after a partial DDL application', async () => {
  const columns = new Set([
    'orders.payment_status',
    'payment_transactions.merchant_reference',
    'payment_transactions.vnpay_create_date',
    'payment_transactions.initiated_at',
  ]);
  const indexes = new Set(['payment_transactions.uq_payment_transactions_order']);
  const statements = [];
  const connection = {
    async query(sql, params = []) {
      if (sql.includes('information_schema.columns')) {
        return [[...(columns.has(`${params[1]}.${params[2]}`) ? [{ name: params[2] }] : [])]];
      }
      if (sql.includes('information_schema.statistics')) {
        return [[...(indexes.has(`${params[1]}.${params[2]}`) ? [{ name: params[2] }] : [])]];
      }
      if (sql.startsWith('SELECT order_id FROM payment_transactions')) return [[]];
      statements.push(sql);
      const addedColumn = sql.match(/ALTER TABLE (\w+) ADD COLUMN (\w+)/);
      if (addedColumn) columns.add(`${addedColumn[1]}.${addedColumn[2]}`);
      const addedIndex = sql.match(/ALTER TABLE (\w+) ADD (?:UNIQUE )?KEY (\w+)/);
      if (addedIndex) indexes.add(`${addedIndex[1]}.${addedIndex[2]}`);
      return [{ affectedRows: 1 }];
    },
  };

  await applyVnpaySandboxMigration(connection, 'goc_desk_qa');
  const appliedCount = statements.length;
  await applyVnpaySandboxMigration(connection, 'goc_desk_qa');
  assert.ok(appliedCount > 0);
  assert.equal(statements.length, appliedCount);
  assert.ok(columns.has('payment_transactions.review_required'));
  assert.ok(indexes.has('payment_transactions.ix_payment_transactions_reconcile'));
});

test('VNPAY migration refuses ambiguous order payment history before creating a unique index', async () => {
  const columns = new Set([
    'orders.payment_status',
    'payment_transactions.merchant_reference',
    'payment_transactions.vnpay_create_date',
    'payment_transactions.vnpay_expire_date',
    'payment_transactions.expires_at',
    'payment_transactions.next_reconcile_at',
    'payment_transactions.reconcile_attempts',
    'payment_transactions.reconcile_lease_expires_at',
    'payment_transactions.reconcile_token',
    'payment_transactions.review_required',
  ]);
  const connection = {
    async query(sql, params = []) {
      if (sql.includes('information_schema.columns')) return [[{ name: params[2] }]];
      if (sql.includes('information_schema.statistics')) return [[]];
      if (sql.startsWith('SELECT order_id FROM payment_transactions')) return [[{ order_id: 10 }]];
      return [{ affectedRows: 1 }];
    },
  };
  await assert.rejects(applyVnpaySandboxMigration(connection, 'goc_desk_qa'), /duplicate order_id values exist/);
});

test('membership tier description migration skips a column after a partial run', async () => {
  let hasDescription = false;
  let additions = 0;
  const connection = {
    async query(sql) {
      if (sql.includes('information_schema.columns')) return [[...(hasDescription ? [{ name: 'description' }] : [])]];
      if (sql.startsWith('ALTER TABLE membership_tiers ADD COLUMN description')) {
        hasDescription = true;
        additions += 1;
      }
      return [{ affectedRows: 1 }];
    },
  };
  await applyMembershipTierDescriptionMigration(connection, 'goc_desk_qa');
  await applyMembershipTierDescriptionMigration(connection, 'goc_desk_qa');
  assert.equal(additions, 1);
});
