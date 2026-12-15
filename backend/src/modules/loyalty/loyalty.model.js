const pool = require('../../config/database');

const RULE_CODES = new Set(['order_earn_rate', 'point_discount_value', 'redemption_cap', 'review_bonus']);

function parseJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function createLoyaltyModel(database = pool) {
  async function getOverview(userId) {
    const [rows] = await database.execute(
      `SELECT u.id, u.lifetime_qualifying_spend, u.membership_tier_id,
        (SELECT COALESCE(SUM(points_delta), 0) FROM point_transactions WHERE user_id = u.id) AS points_balance,
        t.name AS tier_name, t.description AS tier_description, t.benefits AS tier_benefits
       FROM users u LEFT JOIN membership_tiers t ON t.id = u.membership_tier_id AND t.is_active = TRUE
       WHERE u.id = ? AND u.role = 'member' AND u.account_status = 'active' LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return null;
    const row = rows[0];
    return {
      pointsBalance: String(row.points_balance || 0),
      lifetimeQualifyingSpend: String(row.lifetime_qualifying_spend || 0),
      tier: row.tier_name ? { name: row.tier_name, description: row.tier_description, benefits: parseJson(row.tier_benefits) } : null,
    };
  }

  async function listTransactions(userId) {
    const [rows] = await database.execute(
      `SELECT id, transaction_type, points_delta, description, created_at
       FROM point_transactions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`,
      [userId],
    );
    return rows.map((row) => ({
      id: String(row.id),
      type: row.transaction_type,
      pointsDelta: String(row.points_delta),
      description: row.description,
      createdAt: row.created_at,
    }));
  }

  async function listRedemptions(userId) {
    const [rows] = await database.execute(
      `SELECT rr.id, rr.reward_id, rr.points_spent, rr.status, rr.redeemed_at, rr.fulfilled_at,
        rr.voucher_id, v.code AS voucher_code, r.name AS reward_name
       FROM reward_redemptions rr JOIN rewards r ON r.id = rr.reward_id
       LEFT JOIN vouchers v ON v.id = rr.voucher_id
       WHERE rr.user_id = ? ORDER BY rr.redeemed_at DESC, rr.id DESC LIMIT 100`,
      [userId],
    );
    return rows.map((row) => ({
      id: String(row.id),
      rewardId: String(row.reward_id),
      rewardName: row.reward_name,
      pointsSpent: String(row.points_spent),
      status: row.status,
      redeemedAt: row.redeemed_at,
      fulfilledAt: row.fulfilled_at,
      voucherCode: row.voucher_code,
    }));
  }

  async function listMyVouchers(userId) {
    const [rows] = await database.execute(
      `SELECT uv.id, uv.status, uv.expires_at, v.code, v.name, v.description,
        v.discount_type, v.discount_value, v.minimum_order_amount, v.maximum_discount_amount, v.valid_until
       FROM user_vouchers uv JOIN vouchers v ON v.id = uv.voucher_id
       WHERE uv.user_id = ? AND uv.status = 'available'
         AND (uv.expires_at IS NULL OR uv.expires_at >= CURRENT_TIMESTAMP)
         AND v.status = 'active' AND v.valid_from <= CURRENT_TIMESTAMP
         AND v.valid_until >= CURRENT_TIMESTAMP
       ORDER BY COALESCE(uv.expires_at, v.valid_until) ASC, uv.id ASC`,
      [userId],
    );
    return rows.map((row) => ({
      id: String(row.id), code: row.code, name: row.name, description: row.description,
      status: row.status, discountType: row.discount_type, discountValue: String(row.discount_value),
      minimumOrderAmount: String(row.minimum_order_amount),
      maximumDiscountAmount: row.maximum_discount_amount == null ? null : String(row.maximum_discount_amount),
      expiresAt: row.expires_at || row.valid_until,
    }));
  }

  async function listAdminRedemptions(status = null) {
    const statusFilter = status ? 'WHERE rr.status = ?' : '';
    const values = status ? [status] : [];
    const [rows] = await database.execute(
      `SELECT rr.id, rr.reward_id, rr.points_spent, rr.status, rr.redeemed_at, rr.fulfilled_at,
        rr.voucher_id, v.code AS voucher_code, r.name AS reward_name,
        u.id AS user_id, u.full_name AS customer_name, u.email AS customer_email
       FROM reward_redemptions rr
       JOIN rewards r ON r.id = rr.reward_id
       JOIN users u ON u.id = rr.user_id
       LEFT JOIN vouchers v ON v.id = rr.voucher_id
       ${statusFilter}
       ORDER BY (rr.status = 'pending') DESC, rr.redeemed_at ASC, rr.id ASC LIMIT 500`,
      values,
    );
    return rows.map((row) => ({
      id: String(row.id),
      rewardId: String(row.reward_id),
      rewardName: row.reward_name,
      pointsSpent: String(row.points_spent),
      status: row.status,
      redeemedAt: row.redeemed_at,
      fulfilledAt: row.fulfilled_at,
      voucherCode: row.voucher_code,
      customer: {
        id: String(row.user_id),
        fullName: row.customer_name,
        email: row.customer_email,
      },
    }));
  }

  async function fulfillRedemption(redemptionId) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        'SELECT id, status FROM reward_redemptions WHERE id = ? LIMIT 1 FOR UPDATE', [redemptionId],
      );
      const redemption = rows[0];
      if (!redemption) return await rollbackResult(connection, { error: 'REDEMPTION_NOT_FOUND' });
      if (redemption.status !== 'pending') {
        return await rollbackResult(connection, { error: 'REDEMPTION_NOT_PENDING' });
      }

      await connection.execute(
        `UPDATE reward_redemptions
         SET status = 'fulfilled', fulfilled_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending'`,
        [redemptionId],
      );
      const [updatedRows] = await connection.execute(
        'SELECT fulfilled_at FROM reward_redemptions WHERE id = ? LIMIT 1', [redemptionId],
      );
      await connection.commit();
      return {
        id: String(redemptionId),
        status: 'fulfilled',
        fulfilledAt: updatedRows[0]?.fulfilled_at ?? null,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async function listTiers() {
    const [rows] = await database.execute(
      `SELECT id, name, description, qualifying_spend_threshold, benefits FROM membership_tiers
       WHERE is_active = TRUE ORDER BY tier_rank ASC, id ASC`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      name: row.name,
      description: row.description,
      qualifyingSpendThreshold: row.qualifying_spend_threshold == null
        ? null
        : String(row.qualifying_spend_threshold),
      benefits: parseJson(row.benefits),
    }));
  }

  async function listAdminTiers() {
    const [rows] = await database.execute(
      `SELECT id, code, name, description, tier_rank, qualifying_spend_threshold, benefits, is_active
       FROM membership_tiers ORDER BY tier_rank ASC, id ASC`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      code: row.code,
      name: row.name,
      description: row.description,
      tierRank: Number(row.tier_rank),
      qualifyingSpendThreshold: row.qualifying_spend_threshold == null
        ? null
        : String(row.qualifying_spend_threshold),
      benefits: parseJson(row.benefits),
      isActive: Boolean(row.is_active),
    }));
  }

  async function createTier(input) {
    try {
      const [result] = await database.execute(
        `INSERT INTO membership_tiers
          (code, name, description, tier_rank, qualifying_spend_threshold, benefits, is_active)
         VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?)`,
        [
          input.code, input.name, input.description ?? null, input.tierRank, input.qualifyingSpendThreshold,
          input.benefits == null ? null : JSON.stringify(input.benefits), input.isActive,
        ],
      );
      return {
        id: String(result.insertId),
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        tierRank: input.tierRank,
        qualifyingSpendThreshold: input.qualifyingSpendThreshold == null
          ? null
          : String(input.qualifyingSpendThreshold),
        benefits: input.benefits ?? null,
        isActive: input.isActive,
      };
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return { error: 'TIER_CODE_OR_RANK_EXISTS' };
      throw error;
    }
  }

  async function updateTier(tierId, patch) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [currentRows] = await connection.execute(
        `SELECT id, code, name, description, tier_rank, qualifying_spend_threshold, benefits, is_active
         FROM membership_tiers WHERE id = ? LIMIT 1 FOR UPDATE`,
        [tierId],
      );
      if (!currentRows[0]) return await rollbackResult(connection, null);

      const columns = {
        name: 'name',
        description: 'description',
        tierRank: 'tier_rank',
        qualifyingSpendThreshold: 'qualifying_spend_threshold',
        benefits: 'benefits',
        isActive: 'is_active',
      };
      const assignments = [];
      const values = [];
      for (const [key, column] of Object.entries(columns)) {
        if (!Object.hasOwn(patch, key)) continue;
        assignments.push(key === 'benefits' ? 'benefits = CAST(? AS JSON)' : column + ' = ?');
        values.push(key === 'benefits' && patch[key] != null ? JSON.stringify(patch[key]) : patch[key]);
      }
      values.push(tierId);
      await connection.execute('UPDATE membership_tiers SET ' + assignments.join(', ') + ' WHERE id = ?', values);
      const [updatedRows] = await connection.execute(
        `SELECT id, code, name, description, tier_rank, qualifying_spend_threshold, benefits, is_active
         FROM membership_tiers WHERE id = ? LIMIT 1`,
        [tierId],
      );
      const row = updatedRows[0];
      await connection.commit();
      return row ? {
        id: String(row.id),
        code: row.code,
        name: row.name,
        description: row.description,
        tierRank: Number(row.tier_rank),
        qualifyingSpendThreshold: row.qualifying_spend_threshold == null
          ? null
          : String(row.qualifying_spend_threshold),
        benefits: parseJson(row.benefits),
        isActive: Boolean(row.is_active),
      } : null;
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return { error: 'TIER_CODE_OR_RANK_EXISTS' };
      throw error;
    } finally {
      connection.release();
    }
  }

  async function listRewards() {
    const [rows] = await database.execute(
      `SELECT r.id, r.name, r.description, r.reward_type, r.points_cost, r.voucher_id,
        v.valid_until
       FROM rewards r LEFT JOIN vouchers v ON v.id = r.voucher_id
       WHERE r.is_active = TRUE
         AND (r.voucher_id IS NULL OR (
           v.status = 'active'
           AND v.valid_from <= CURRENT_TIMESTAMP
           AND v.valid_until >= CURRENT_TIMESTAMP
         ))
       ORDER BY r.points_cost ASC, r.id ASC`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      name: row.name,
      description: row.description,
      type: row.reward_type,
      pointsCost: String(row.points_cost),
      expiresAt: row.valid_until,
    }));
  }

  async function listRules({ includeInactive = false } = {}) {
    const [rows] = await database.execute(
      `SELECT code, name, rule_type, parameters, is_active
       FROM loyalty_rules ${includeInactive ? '' : 'WHERE is_active = TRUE'} ORDER BY id ASC`,
    );
    return rows.map((row) => ({
      code: row.code,
      name: row.name,
      type: row.rule_type,
      parameters: parseJson(row.parameters),
      isActive: Boolean(row.is_active),
    }));
  }

  async function updateRule(code, parameters, isActive) {
    if (!RULE_CODES.has(code)) return null;
    const [result] = await database.execute(
      `UPDATE loyalty_rules SET parameters = CAST(? AS JSON), is_active = COALESCE(?, is_active)
       WHERE code = ?`,
      [JSON.stringify(parameters), isActive === undefined ? null : isActive, code],
    );
    if (result.affectedRows === 0) {
      const [rows] = await database.execute(
        `SELECT code FROM loyalty_rules WHERE code = ?`,
        [code],
      );
      if (!rows.length) return null;
    }
    const [rows] = await database.execute(
      `SELECT code, name, rule_type, parameters, is_active
       FROM loyalty_rules WHERE code = ? LIMIT 1`,
      [code],
    );
    const row = rows[0];
    return row ? {
      code: row.code,
      name: row.name,
      type: row.rule_type,
      parameters: parseJson(row.parameters),
      isActive: Boolean(row.is_active),
    } : null;
  }

  async function redeem(userId, rewardId) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [users] = await connection.execute(
        `SELECT id FROM users
         WHERE id = ? AND role = 'member' AND account_status = 'active'
         LIMIT 1 FOR UPDATE`,
        [userId],
      );
      if (!users[0]) return await rollbackResult(connection, null);

      const [rewards] = await connection.execute(
        `SELECT r.id, r.name, r.voucher_id, r.points_cost, v.code AS voucher_code, v.valid_until
         FROM rewards r LEFT JOIN vouchers v ON v.id = r.voucher_id
         WHERE r.id = ? AND r.is_active = TRUE
           AND (r.voucher_id IS NULL OR (
             v.status = 'active'
             AND v.valid_from <= CURRENT_TIMESTAMP
             AND v.valid_until >= CURRENT_TIMESTAMP
           ))
         LIMIT 1 FOR UPDATE`,
        [rewardId],
      );
      const reward = rewards[0];
      if (!reward) return await rollbackResult(connection, { error: 'REWARD_NOT_FOUND' });

      const [balances] = await connection.execute(
        `SELECT COALESCE(SUM(points_delta), 0) AS balance
         FROM point_transactions WHERE user_id = ?`,
        [userId],
      );
      const balance = BigInt(balances[0]?.balance || 0);
      const cost = BigInt(reward.points_cost);
      if (cost > 9223372036854775807n) {
        return await rollbackResult(connection, { error: 'REWARD_NOT_FOUND' });
      }
      if (balance < cost) {
        return await rollbackResult(connection, { error: 'INSUFFICIENT_POINTS' });
      }

      const [inserted] = await connection.execute(
        `INSERT INTO reward_redemptions (user_id, reward_id, voucher_id, points_spent, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [userId, reward.id, reward.voucher_id, reward.points_cost],
      );

      if (reward.voucher_id) {
        await connection.execute(
          `INSERT INTO user_vouchers (user_id, voucher_id, status, expires_at)
           VALUES (?, ?, 'available', ?)`,
          [userId, reward.voucher_id, reward.valid_until],
        );
      }

      await connection.execute(
        `INSERT INTO point_transactions
           (user_id, reward_redemption_id, transaction_type, points_delta, description)
         VALUES (?, ?, 'redeem', ?, ?)`,
        [userId, inserted.insertId, (-cost).toString(), 'Đổi phần thưởng: ' + reward.name],
      );
      await connection.execute(
        'UPDATE users SET points_balance = ? WHERE id = ?',
        [String(balance - cost), userId],
      );
      await connection.commit();
      return {
        id: String(inserted.insertId),
        rewardId: String(reward.id),
        rewardName: reward.name,
        pointsSpent: String(cost),
        status: 'pending',
        voucherCode: reward.voucher_code,
        expiresAt: reward.valid_until,
      };
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return { error: 'REWARD_ALREADY_REDEEMED' };
      throw error;
    } finally {
      connection.release();
    }
  }

  async function rollbackResult(connection, result) {
    await connection.rollback();
    return result;
  }

  return {
    getOverview,
    createTier,
    fulfillRedemption,
    listAdminRedemptions,
    listAdminTiers,
    listRedemptions,
    listMyVouchers,
    listRewards,
    listRules,
    listTiers,
    listTransactions,
    redeem,
    updateRule,
    updateTier,
  };
}

module.exports = { createLoyaltyModel, parseJson };
