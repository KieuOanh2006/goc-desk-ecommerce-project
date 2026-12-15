require('dotenv').config();

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

const MIGRATIONS_DIRECTORY = path.resolve(__dirname, '../migrations');
const LOCK_NAME = 'gocdesk-schema-migrations';

function getMigrations(directory = MIGRATIONS_DIRECTORY) {
  return fs.readdirSync(directory)
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
    .sort()
    .map((name) => {
      const match = name.match(/^(\d{3})_/);
      const sql = fs.readFileSync(path.join(directory, name), 'utf8').replace(/\r\n/g, '\n');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      const crlfChecksum = crypto.createHash('sha256').update(sql.replace(/\n/g, '\r\n')).digest('hex');
      return {
        version: Number(match[1]),
        name,
        checksum,
        checksumVariants: crlfChecksum === checksum ? [] : [crlfChecksum],
        sql,
      };
    });
}

function validateMigrations(migrations) {
  if (!migrations.length || migrations[0].version !== 1) {
    throw new Error('Database migrations must start at version 001.');
  }
  for (let index = 0; index < migrations.length; index += 1) {
    if (migrations[index].version !== index + 1) {
      throw new Error('Database migration versions must be consecutive.');
    }
    if (!migrations[index].sql.trim()) throw new Error(`Database migration ${migrations[index].name} is empty.`);
  }
}

async function hasColumn(connection, databaseName, tableName, columnName) {
  const [rows] = await connection.query(
    `SELECT COLUMN_NAME FROM information_schema.columns
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [databaseName, tableName, columnName],
  );
  return rows.length > 0;
}

async function hasIndex(connection, databaseName, tableName, indexName) {
  const [rows] = await connection.query(
    `SELECT INDEX_NAME FROM information_schema.statistics
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [databaseName, tableName, indexName],
  );
  return rows.length > 0;
}

async function hasForeignKey(connection, databaseName, tableName, constraintName) {
  const [rows] = await connection.query(
    `SELECT CONSTRAINT_NAME FROM information_schema.table_constraints
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY' LIMIT 1`,
    [databaseName, tableName, constraintName],
  );
  return rows.length > 0;
}

async function applyVnpaySandboxMigration(connection, databaseName) {
  const columns = [
    ['orders', 'payment_status', 'ALTER TABLE orders ADD COLUMN payment_status VARCHAR(24) NOT NULL DEFAULT \'not_required\' AFTER payment_method'],
    ['payment_transactions', 'merchant_reference', 'ALTER TABLE payment_transactions ADD COLUMN merchant_reference VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER provider'],
    ['payment_transactions', 'vnpay_create_date', 'ALTER TABLE payment_transactions ADD COLUMN vnpay_create_date CHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER merchant_reference'],
    ['payment_transactions', 'vnpay_expire_date', 'ALTER TABLE payment_transactions ADD COLUMN vnpay_expire_date CHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER vnpay_create_date'],
    ['payment_transactions', 'expires_at', 'ALTER TABLE payment_transactions ADD COLUMN expires_at DATETIME NULL AFTER initiated_at'],
    ['payment_transactions', 'next_reconcile_at', 'ALTER TABLE payment_transactions ADD COLUMN next_reconcile_at DATETIME NULL AFTER expires_at'],
    ['payment_transactions', 'reconcile_attempts', 'ALTER TABLE payment_transactions ADD COLUMN reconcile_attempts INT UNSIGNED NOT NULL DEFAULT 0 AFTER next_reconcile_at'],
    ['payment_transactions', 'reconcile_lease_expires_at', 'ALTER TABLE payment_transactions ADD COLUMN reconcile_lease_expires_at DATETIME NULL AFTER reconcile_attempts'],
    ['payment_transactions', 'reconcile_token', 'ALTER TABLE payment_transactions ADD COLUMN reconcile_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER reconcile_lease_expires_at'],
    ['payment_transactions', 'review_required', 'ALTER TABLE payment_transactions ADD COLUMN review_required BOOLEAN NOT NULL DEFAULT FALSE AFTER reconcile_token'],
  ];
  for (const [tableName, columnName, statement] of columns) {
    if (!await hasColumn(connection, databaseName, tableName, columnName)) await connection.query(statement);
  }

  const indexes = [
    ['uq_payment_transactions_order', 'UNIQUE KEY uq_payment_transactions_order (order_id)', 'order_id'],
    ['uq_payment_transactions_merchant_reference', 'UNIQUE KEY uq_payment_transactions_merchant_reference (merchant_reference)', 'merchant_reference'],
    ['ix_payment_transactions_reconcile', 'KEY ix_payment_transactions_reconcile (status, next_reconcile_at, reconcile_lease_expires_at)', null],
  ];
  for (const [indexName, definition, duplicateColumn] of indexes) {
    if (await hasIndex(connection, databaseName, 'payment_transactions', indexName)) continue;
    if (duplicateColumn) {
      const [duplicates] = await connection.query(
        `SELECT ${duplicateColumn} FROM payment_transactions
         WHERE ${duplicateColumn} IS NOT NULL GROUP BY ${duplicateColumn} HAVING COUNT(*) > 1 LIMIT 1`,
      );
      if (duplicates.length) throw new Error(`Cannot add ${indexName}: duplicate ${duplicateColumn} values exist.`);
    }
    await connection.query(`ALTER TABLE payment_transactions ADD ${definition}`);
  }
}

async function applyMembershipTierDescriptionMigration(connection, databaseName) {
  if (!await hasColumn(connection, databaseName, 'membership_tiers', 'description')) {
    await connection.query('ALTER TABLE membership_tiers ADD COLUMN description VARCHAR(500) NULL AFTER name');
  }
}

async function applyVerifiedReviewMigration(connection, databaseName) {
  const columns = [
    ['product_reviews', 'order_item_id', 'ALTER TABLE product_reviews ADD COLUMN order_item_id BIGINT UNSIGNED NULL AFTER user_id'],
    ['product_reviews', 'purchase_verified', 'ALTER TABLE product_reviews ADD COLUMN purchase_verified BOOLEAN NOT NULL DEFAULT FALSE AFTER order_item_id'],
    ['product_reviews', 'review_bonus_points', 'ALTER TABLE product_reviews ADD COLUMN review_bonus_points BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER purchase_verified'],
    ['product_reviews', 'rejection_reason', 'ALTER TABLE product_reviews ADD COLUMN rejection_reason VARCHAR(1000) NULL AFTER admin_response'],
    ['point_transactions', 'review_id', 'ALTER TABLE point_transactions ADD COLUMN review_id BIGINT UNSIGNED NULL AFTER reward_redemption_id'],
  ];
  for (const [tableName, columnName, statement] of columns) {
    if (!await hasColumn(connection, databaseName, tableName, columnName)) await connection.query(statement);
  }

  if (!await hasIndex(connection, databaseName, 'product_reviews', 'ix_product_reviews_purchase')) {
    await connection.query('ALTER TABLE product_reviews ADD KEY ix_product_reviews_purchase (product_id, user_id, purchase_verified)');
  }
  if (!await hasForeignKey(connection, databaseName, 'product_reviews', 'fk_product_reviews_order_item')) {
    await connection.query(`ALTER TABLE product_reviews
      ADD CONSTRAINT fk_product_reviews_order_item FOREIGN KEY (order_item_id)
      REFERENCES order_items (id) ON DELETE RESTRICT ON UPDATE CASCADE`);
  }

  await connection.query(`UPDATE product_reviews pr
    JOIN (
      SELECT oi.product_id, o.user_id, MAX(oi.id) AS order_item_id
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.order_status = 'delivered' AND oi.product_id IS NOT NULL
      GROUP BY oi.product_id, o.user_id
    ) delivered ON delivered.product_id = pr.product_id AND delivered.user_id = pr.user_id
    SET pr.order_item_id = delivered.order_item_id, pr.purchase_verified = TRUE`);

  if (!await hasIndex(connection, databaseName, 'point_transactions', 'uq_point_transactions_review_type')) {
    await connection.query('ALTER TABLE point_transactions ADD UNIQUE KEY uq_point_transactions_review_type (review_id, transaction_type)');
  }
  if (!await hasForeignKey(connection, databaseName, 'point_transactions', 'fk_point_transactions_review')) {
    await connection.query(`ALTER TABLE point_transactions
      ADD CONSTRAINT fk_point_transactions_review FOREIGN KEY (review_id)
      REFERENCES product_reviews (id) ON DELETE RESTRICT ON UPDATE CASCADE`);
  }
  await connection.query(`INSERT IGNORE INTO loyalty_rules (code, name, rule_type, parameters, is_active)
    VALUES ('review_bonus', 'Điểm thưởng đánh giá', 'review_bonus', JSON_OBJECT('points', 5), TRUE)`);
}

async function applySupportMessageCursorIndex(connection, databaseName) {
  if (!await hasIndex(connection, databaseName, 'support_messages', 'ix_support_messages_conversation_id')) {
    await connection.query('ALTER TABLE support_messages ADD KEY ix_support_messages_conversation_id (conversation_id, id)');
  }
}

async function runMigrations({ connection, databaseName, migrations = getMigrations(), logger = console }) {
  if (!/^[A-Za-z0-9_]+$/.test(databaseName || '')) {
    throw new Error('DB_NAME must be configured as a valid MySQL database name.');
  }
  validateMigrations(migrations);

  const [lockRows] = await connection.query('SELECT GET_LOCK(?, 15) AS acquired', [LOCK_NAME]);
  if (Number(lockRows[0]?.acquired) !== 1) throw new Error('Could not acquire the database migration lock.');

  try {
    const [tableRows] = await connection.query(
      `SELECT TABLE_NAME AS tableName
       FROM information_schema.tables
       WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
      [databaseName],
    );
    const tableNames = new Set(tableRows.map((row) => row.tableName));
    const ledgerExists = tableNames.has('schema_migrations');

    if (!ledgerExists && tableNames.size > 0) {
      throw new Error('Database has existing tables without migration history; refusing to apply a baseline schema.');
    }

    if (!ledgerExists) {
      await connection.query(
        `CREATE TABLE schema_migrations (
          version INT UNSIGNED NOT NULL,
          name VARCHAR(180) NOT NULL,
          checksum CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
          applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (version),
          UNIQUE KEY uq_schema_migrations_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
      );
    }

    const [appliedRows] = await connection.query(
      'SELECT version, name, checksum FROM schema_migrations ORDER BY version ASC',
    );
    const appliedByVersion = new Map(appliedRows.map((row) => [Number(row.version), row]));
    if (ledgerExists && appliedRows.length === 0 && tableNames.size > 1) {
      throw new Error('Database migration ledger is empty but application tables exist; refusing to guess database state.');
    }

    for (const applied of appliedRows) {
      const migration = migrations.find((item) => item.version === Number(applied.version));
      const checksumMatches = migration && (migration.checksum === applied.checksum
        || migration.checksumVariants?.includes(applied.checksum));
      if (!migration || migration.name !== applied.name || !checksumMatches) {
        throw new Error(`Database migration history does not match version ${applied.version}; refusing to alter data.`);
      }
    }

    let appliedCount = 0;
    for (const migration of migrations) {
      if (appliedByVersion.has(migration.version)) continue;
      if (migration.version !== appliedByVersion.size + 1) {
        throw new Error(`Database migration history has a gap before version ${migration.version}.`);
      }
      if (migration.name === '009_verified_product_reviews.sql') {
        await applyVerifiedReviewMigration(connection, databaseName);
      } else if (migration.name === '010_support_message_cursor_index.sql') {
        await applySupportMessageCursorIndex(connection, databaseName);
      } else if (migration.name === '011_vnpay_sandbox_payments.sql') {
        await applyVnpaySandboxMigration(connection, databaseName);
      } else if (migration.name === '012_membership_tier_description.sql') {
        await applyMembershipTierDescriptionMigration(connection, databaseName);
      } else {
        await connection.query(migration.sql);
      }
      await connection.query(
        'INSERT INTO schema_migrations (version, name, checksum) VALUES (?, ?, ?)',
        [migration.version, migration.name, migration.checksum],
      );
      appliedByVersion.set(migration.version, migration);
      appliedCount += 1;
    }

    logger.log(appliedCount ? `Applied ${appliedCount} database migration(s).` : 'Database schema is up to date.');
    return { appliedCount, currentVersion: appliedByVersion.size };
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
  }
}

async function main() {
  const databaseName = process.env.DB_NAME?.trim();
  const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD'];
  const missing = required.filter((name) => process.env[name] === undefined);
  if (!databaseName || missing.length) {
    throw new Error(`Database configuration is incomplete (${[...missing, ...(!databaseName ? ['DB_NAME'] : [])].join(', ')}).`);
  }
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: databaseName,
    multipleStatements: true,
    connectTimeout: 10000,
  });
  try {
    await runMigrations({ connection, databaseName });
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Database migration failed safely: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  applyMembershipTierDescriptionMigration,
  applySupportMessageCursorIndex,
  applyVerifiedReviewMigration,
  applyVnpaySandboxMigration,
  getMigrations,
  runMigrations,
  validateMigrations,
};
