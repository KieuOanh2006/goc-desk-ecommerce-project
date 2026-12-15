const pool = require('../../config/database');

function dateTimeForComparison(value) {
  if (!(value instanceof Date)) return String(value).replace('T', ' ').slice(0, 19);
  const pad = (part) => String(part).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} `
    + `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
}

function hasValidRange(validFrom, validUntil) {
  return validFrom == null || validUntil == null
    || dateTimeForComparison(validFrom) < dateTimeForComparison(validUntil);
}

async function withTransaction(database, callback) {
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    if (result?.error) {
      await connection.rollback();
      return result;
    }
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function createCommerceModel(database = pool) {
  async function listShippingRates(publicOnly = true) {
    const activeFilter = publicOnly
      ? 'WHERE is_active = TRUE AND (valid_from IS NULL OR valid_from <= CURRENT_TIMESTAMP) AND (valid_until IS NULL OR valid_until >= CURRENT_TIMESTAMP)'
      : '';
    const [rows] = await database.execute(
      'SELECT id, region_code, region_name, shipping_fee, is_active, valid_from, valid_until '
      + 'FROM shipping_rates ' + activeFilter + ' ORDER BY region_name ASC, id ASC',
    );
    return rows.map((row) => ({
      id: String(row.id),
      regionCode: row.region_code,
      regionName: row.region_name,
      shippingFee: String(row.shipping_fee),
      isActive: Boolean(row.is_active),
      validFrom: row.valid_from,
      validUntil: row.valid_until,
    }));
  }

  async function createShippingRate(input) {
    if (!hasValidRange(input.validFrom, input.validUntil)) return { error: 'INVALID_VALIDITY_RANGE' };
    const [result] = await database.execute(
      'INSERT INTO shipping_rates (region_code, region_name, shipping_fee, valid_from, valid_until) VALUES (?, ?, ?, ?, ?)',
      [input.regionCode, input.regionName, input.shippingFee, input.validFrom || null, input.validUntil || null],
    );
    return { id: String(result.insertId), ...input, isActive: true };
  }

  async function updateShippingRate(id, patch) {
    const columns = {
      regionName: 'region_name',
      shippingFee: 'shipping_fee',
      validFrom: 'valid_from',
      validUntil: 'valid_until',
      isActive: 'is_active',
    };
    return withTransaction(database, async (connection) => {
      const [currentRows] = await connection.execute(
        'SELECT valid_from, valid_until FROM shipping_rates WHERE id = ? LIMIT 1 FOR UPDATE', [id],
      );
      const current = currentRows[0];
      if (!current) return null;
      const validFrom = Object.hasOwn(patch, 'validFrom') ? patch.validFrom : current.valid_from;
      const validUntil = Object.hasOwn(patch, 'validUntil') ? patch.validUntil : current.valid_until;
      if (!hasValidRange(validFrom, validUntil)) return { error: 'INVALID_VALIDITY_RANGE' };

      const assignments = [];
      const values = [];
      for (const [key, column] of Object.entries(columns)) {
        if (!Object.hasOwn(patch, key)) continue;
        assignments.push(column + ' = ?');
        values.push(patch[key]);
      }
      values.push(id);
      await connection.execute('UPDATE shipping_rates SET ' + assignments.join(', ') + ' WHERE id = ?', values);
      const [rows] = await connection.execute(
        'SELECT id, region_code, region_name, shipping_fee, is_active, valid_from, valid_until FROM shipping_rates WHERE id = ? LIMIT 1', [id],
      );
      const row = rows[0];
      return row ? {
        id: String(row.id), regionCode: row.region_code, regionName: row.region_name,
        shippingFee: String(row.shipping_fee), isActive: Boolean(row.is_active),
        validFrom: row.valid_from, validUntil: row.valid_until,
      } : null;
    });
  }

  async function listVouchers() {
    const [rows] = await database.execute(
      'SELECT id, code, name, description, discount_type, discount_value, minimum_order_amount, '
      + 'maximum_discount_amount, valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status '
      + 'FROM vouchers ORDER BY created_at DESC, id DESC',
    );
    return rows.map((row) => ({
      id: String(row.id), code: row.code, name: row.name, description: row.description,
      discountType: row.discount_type, discountValue: String(row.discount_value),
      minimumOrderAmount: String(row.minimum_order_amount),
      maximumDiscountAmount: row.maximum_discount_amount == null ? null : String(row.maximum_discount_amount),
      validFrom: row.valid_from, validUntil: row.valid_until,
      totalUsageLimit: row.total_usage_limit == null ? null : Number(row.total_usage_limit),
      perUserUsageLimit: row.per_user_usage_limit == null ? null : Number(row.per_user_usage_limit),
      isPublic: Boolean(row.is_public), status: row.status,
    }));
  }

  async function listPublicVouchers() {
    const [rows] = await database.execute(
      `SELECT id, code, name, description, discount_type, discount_value, minimum_order_amount,
        maximum_discount_amount, valid_until
       FROM vouchers WHERE is_public = TRUE AND status = 'active'
         AND valid_from <= CURRENT_TIMESTAMP AND valid_until >= CURRENT_TIMESTAMP
         AND (total_usage_limit IS NULL OR total_usage_limit > (
           SELECT COUNT(*) FROM voucher_usages vu
           WHERE vu.voucher_id = vouchers.id AND vu.status = 'used'
         ))
       ORDER BY valid_until ASC, id ASC`,
    );
    return rows.map((row) => ({
      id: String(row.id), code: row.code, name: row.name, description: row.description,
      discountType: row.discount_type, discountValue: String(row.discount_value),
      minimumOrderAmount: String(row.minimum_order_amount),
      maximumDiscountAmount: row.maximum_discount_amount == null ? null : String(row.maximum_discount_amount),
      validUntil: row.valid_until,
    }));
  }

  async function createVoucher(input) {
    if (!hasValidRange(input.validFrom, input.validUntil)) return { error: 'INVALID_VALIDITY_RANGE' };
    try {
      const [result] = await database.execute(
        'INSERT INTO vouchers (code, name, description, discount_type, discount_value, minimum_order_amount, '
        + 'maximum_discount_amount, valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          input.code, input.name, input.description || null, input.discountType, input.discountValue,
          input.minimumOrderAmount, input.maximumDiscountAmount ?? null, input.validFrom, input.validUntil,
          input.totalUsageLimit ?? null, input.perUserUsageLimit ?? null, input.isPublic, 'active',
        ],
      );
      return { id: String(result.insertId), ...input, status: 'active' };
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return { error: 'VOUCHER_CODE_EXISTS' };
      throw error;
    }
  }

  async function updateVoucher(id, patch) {
    const columns = {
      name: 'name',
      description: 'description',
      discountType: 'discount_type',
      discountValue: 'discount_value',
      minimumOrderAmount: 'minimum_order_amount',
      maximumDiscountAmount: 'maximum_discount_amount',
      validFrom: 'valid_from',
      validUntil: 'valid_until',
      totalUsageLimit: 'total_usage_limit',
      perUserUsageLimit: 'per_user_usage_limit',
      isPublic: 'is_public',
      status: 'status',
    };
    return withTransaction(database, async (connection) => {
      const [currentRows] = await connection.execute(
        'SELECT discount_type, discount_value, valid_from, valid_until FROM vouchers WHERE id = ? LIMIT 1 FOR UPDATE', [id],
      );
      const current = currentRows[0];
      if (!current) return null;
      const validFrom = Object.hasOwn(patch, 'validFrom') ? patch.validFrom : current.valid_from;
      const validUntil = Object.hasOwn(patch, 'validUntil') ? patch.validUntil : current.valid_until;
      if (!hasValidRange(validFrom, validUntil)) return { error: 'INVALID_VALIDITY_RANGE' };
      const nextType = patch.discountType || current.discount_type;
      const nextValue = patch.discountValue ?? Number(current.discount_value);
      if (nextType === 'percent' && Number(nextValue) > 100) return { error: 'VOUCHER_PERCENT_INVALID' };
      const assignments = [];
      const values = [];
      for (const [key, column] of Object.entries(columns)) {
        if (!Object.hasOwn(patch, key)) continue;
        assignments.push(column + ' = ?');
        values.push(patch[key]);
      }
      values.push(id);
      await connection.execute('UPDATE vouchers SET ' + assignments.join(', ') + ' WHERE id = ?', values);
      const [all] = await connection.execute(
        'SELECT id, code, name, description, discount_type, discount_value, minimum_order_amount, '
        + 'maximum_discount_amount, valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status '
        + 'FROM vouchers WHERE id = ? LIMIT 1', [id],
      );
      const row = all[0];
      return row ? {
        id: String(row.id), code: row.code, name: row.name, description: row.description,
        discountType: row.discount_type, discountValue: String(row.discount_value),
        minimumOrderAmount: String(row.minimum_order_amount),
        maximumDiscountAmount: row.maximum_discount_amount == null ? null : String(row.maximum_discount_amount),
        validFrom: row.valid_from, validUntil: row.valid_until,
        totalUsageLimit: row.total_usage_limit == null ? null : Number(row.total_usage_limit),
        perUserUsageLimit: row.per_user_usage_limit == null ? null : Number(row.per_user_usage_limit),
        isPublic: Boolean(row.is_public), status: row.status,
      } : null;
    });
  }

  async function listRewards() {
    const [rows] = await database.execute(
      'SELECT r.id, r.name, r.description, r.reward_type, r.points_cost, r.voucher_id, r.is_active, v.code AS voucher_code '
      + 'FROM rewards r LEFT JOIN vouchers v ON v.id = r.voucher_id ORDER BY r.points_cost ASC, r.id ASC',
    );
    return rows.map((row) => ({
      id: String(row.id), name: row.name, description: row.description,
      type: row.reward_type, pointsCost: String(row.points_cost),
      voucherId: row.voucher_id == null ? null : String(row.voucher_id),
      voucherCode: row.voucher_code, isActive: Boolean(row.is_active),
    }));
  }

  async function createReward(input) {
    if (input.type === 'voucher') {
      const [vouchers] = await database.execute(
        'SELECT id FROM vouchers WHERE id = ? AND status = ? LIMIT 1',
        [input.voucherId, 'active'],
      );
      if (!vouchers[0]) return { error: 'VOUCHER_NOT_FOUND' };
    }
    const [result] = await database.execute(
      'INSERT INTO rewards (voucher_id, name, description, reward_type, points_cost, is_active) VALUES (?, ?, ?, ?, ?, TRUE)',
      [input.voucherId || null, input.name, input.description || null, input.type, input.pointsCost],
    );
    return { id: String(result.insertId), ...input, isActive: true };
  }

  async function updateReward(id, patch) {
    const columns = { name: 'name', description: 'description', pointsCost: 'points_cost', isActive: 'is_active' };
    const assignments = [];
    const values = [];
    for (const [key, column] of Object.entries(columns)) {
      if (!Object.hasOwn(patch, key)) continue;
      assignments.push(column + ' = ?');
      values.push(patch[key]);
    }
    values.push(id);
    const [result] = await database.execute('UPDATE rewards SET ' + assignments.join(', ') + ' WHERE id = ?', values);
    if (!result.affectedRows) {
      const [rows] = await database.execute('SELECT id FROM rewards WHERE id = ? LIMIT 1', [id]);
      if (!rows.length) return null;
    }
    const [rows] = await database.execute(
      'SELECT r.id, r.name, r.description, r.reward_type, r.points_cost, r.voucher_id, r.is_active, v.code AS voucher_code '
      + 'FROM rewards r LEFT JOIN vouchers v ON v.id = r.voucher_id WHERE r.id = ? LIMIT 1',
      [id],
    );
    const row = rows[0];
    return row ? {
      id: String(row.id), name: row.name, description: row.description,
      type: row.reward_type, pointsCost: String(row.points_cost),
      voucherId: row.voucher_id == null ? null : String(row.voucher_id),
      voucherCode: row.voucher_code, isActive: Boolean(row.is_active),
    } : null;
  }

  return {
    createReward, createShippingRate, createVoucher, listRewards, listShippingRates,
    listPublicVouchers, listVouchers, updateReward, updateShippingRate, updateVoucher,
  };
}

module.exports = { createCommerceModel };
