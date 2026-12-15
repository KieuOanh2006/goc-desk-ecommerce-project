const crypto = require('node:crypto');
const pool = require('../../config/database');
const { minorToMoney, moneyToMinor } = require('./money');
const { parseJson } = require('../loyalty/loyalty.model');

const CONFIG_CODES = ['order_earn_rate', 'point_discount_value', 'redemption_cap'];
const QUOTE_LIFETIME_MINUTES = 10;
const PAYMENT_LIFETIME_MINUTES = 15;
const STATUS_TRANSITIONS = {
  pending_payment: new Set(['cancelled']),
  pending_confirmation: new Set(['confirmed', 'cancelled']),
  confirmed: new Set(['preparing', 'cancelled']),
  preparing: new Set(['shipped', 'cancelled']),
  shipped: new Set(['delivered']),
  delivered: new Set(),
  cancelled: new Set(),
};

function rowToItem(row) {
  const unitMinor = moneyToMinor(row.unit_price);
  const lineMinor = unitMinor * BigInt(row.quantity);
  return {
    variantId: String(row.variant_id),
    productId: String(row.product_id),
    productName: row.product_name,
    productSlug: row.product_slug,
    sku: row.sku,
    colorName: row.color_name,
    colorHex: row.color_hex,
    warrantyMonths: Number(row.warranty_months || 12),
    quantity: Number(row.quantity),
    unitPrice: minorToMoney(unitMinor),
    lineTotal: minorToMoney(lineMinor),
    stockQuantity: Number(row.stock_quantity),
  };
}

function normalizeRegionName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '')
    .replace(/^(thanhpho|tp|tinh|quan|huyen|phuong|xa|thixa|thitran)/, '');
}

function normalizeRegionCode(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

function shippingRateMatchesAddress(shippingRate, address, availableRates = []) {
  const configuredCode = normalizeRegionCode(shippingRate.region_code);
  const configuredName = normalizeRegionName(shippingRate.region_name);
  const addressParts = [address?.ward, address?.district, address?.province];
  const destinationCodes = addressParts
    .map(normalizeRegionCode)
    .filter(Boolean);
  const destinationNames = addressParts
    .map(normalizeRegionName)
    .filter(Boolean);
  const matchesExactly = (rate) => {
    const code = normalizeRegionCode(rate.region_code);
    const name = normalizeRegionName(rate.region_name);
    return Boolean(code && destinationCodes.includes(code))
      || Boolean(name && destinationNames.includes(name));
  };
  if (matchesExactly(shippingRate)) return true;
  const isFallback = configuredCode === 'other' || ['other', 'tinhthanhkhac'].includes(configuredName);
  if (!isFallback) return false;
  return !availableRates.some((rate) => String(rate.id) !== String(shippingRate.id) && matchesExactly(rate));
}

function formatVnpayDate(value) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(value instanceof Date ? value : new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

function createOrdersModel(database = pool, { createOrderNumber = () => (
  'GD' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(5).toString('hex').toUpperCase()
) } = {}) {
  async function calculateVoucher(executor, userId, subtotalMinor, voucherCode, { lock = false } = {}) {
    if (!voucherCode) return { voucher: null, userVoucherId: null, discountMinor: 0n };
    const lockSuffix = lock ? ' FOR UPDATE' : '';
    const [voucherRows] = await executor.execute(
      'SELECT id, code, name, description, discount_type, discount_value, minimum_order_amount, '
      + 'maximum_discount_amount, valid_from, valid_until, total_usage_limit, per_user_usage_limit, is_public, status '
      + 'FROM vouchers WHERE code = ? AND status = ? '
      + 'AND valid_from <= CURRENT_TIMESTAMP AND valid_until >= CURRENT_TIMESTAMP LIMIT 1' + lockSuffix,
      [voucherCode.trim().toUpperCase(), 'active'],
    );
    const voucher = voucherRows[0];
    if (!voucher) return { error: 'VOUCHER_UNAVAILABLE' };
    if (subtotalMinor < moneyToMinor(voucher.minimum_order_amount)) {
      return { error: 'VOUCHER_MINIMUM_NOT_MET', minimumOrderAmount: String(voucher.minimum_order_amount) };
    }

    const [totalUses] = await executor.execute(
      'SELECT COUNT(*) AS usage_count FROM voucher_usages WHERE voucher_id = ? AND status = ?',
      [voucher.id, 'used'],
    );
    if (voucher.total_usage_limit != null && Number(totalUses[0]?.usage_count || 0) >= Number(voucher.total_usage_limit)) {
      return { error: 'VOUCHER_USAGE_LIMIT' };
    }
    if (voucher.per_user_usage_limit != null) {
      const [userUses] = await executor.execute(
        'SELECT COUNT(*) AS usage_count FROM voucher_usages vu JOIN orders o ON o.id = vu.order_id '
        + 'WHERE vu.voucher_id = ? AND vu.status = ? AND o.user_id = ?',
        [voucher.id, 'used', userId],
      );
      if (Number(userUses[0]?.usage_count || 0) >= Number(voucher.per_user_usage_limit)) {
        return { error: 'VOUCHER_USER_LIMIT' };
      }
    }

    let userVoucherId = null;
    if (!voucher.is_public) {
      const [issuedRows] = await executor.execute(
        'SELECT id, expires_at FROM user_vouchers WHERE user_id = ? AND voucher_id = ? AND status = ? '
        + 'AND (expires_at IS NULL OR expires_at >= CURRENT_TIMESTAMP) LIMIT 1' + lockSuffix,
        [userId, voucher.id, 'available'],
      );
      if (!issuedRows[0]) return { error: 'VOUCHER_NOT_ISSUED' };
      userVoucherId = String(issuedRows[0].id);
    }

    let discountMinor = voucher.discount_type === 'percent'
      ? subtotalMinor * moneyToMinor(voucher.discount_value) / 10000n
      : moneyToMinor(voucher.discount_value);
    if (voucher.maximum_discount_amount != null) {
      const capMinor = moneyToMinor(voucher.maximum_discount_amount);
      if (discountMinor > capMinor) discountMinor = capMinor;
    }
    if (discountMinor > subtotalMinor) discountMinor = subtotalMinor;
    return { voucher, userVoucherId, discountMinor };
  }

  async function previewVoucher(userId, voucherCode) {
    const [members] = await database.execute(
      'SELECT id FROM users WHERE id = ? AND role = ? AND account_status = ? LIMIT 1',
      [userId, 'member', 'active'],
    );
    if (!members[0]) return { error: 'MEMBER_NOT_FOUND' };
    const [rows] = await database.execute(
      'SELECT ci.quantity, pv.stock_quantity, pv.status AS variant_status, p.status AS product_status, '
      + 'CASE WHEN pv.sale_price IS NOT NULL '
      + 'AND (pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP) '
      + 'AND (pv.sale_ends_at IS NULL OR pv.sale_ends_at >= CURRENT_TIMESTAMP) '
      + 'THEN pv.sale_price ELSE pv.price END AS unit_price '
      + 'FROM cart_items ci JOIN product_variants pv ON pv.id = ci.variant_id '
      + 'JOIN products p ON p.id = pv.product_id WHERE ci.user_id = ? ORDER BY pv.id ASC',
      [userId],
    );
    if (!rows.length) return { error: 'CART_EMPTY' };
    let subtotalMinor = 0n;
    for (const row of rows) {
      if (row.product_status !== 'active' || row.variant_status !== 'active') return { error: 'CART_ITEM_UNAVAILABLE' };
      if (Number(row.quantity) > Number(row.stock_quantity)) return { error: 'INSUFFICIENT_STOCK' };
      subtotalMinor += moneyToMinor(row.unit_price) * BigInt(row.quantity);
    }
    const result = await calculateVoucher(database, userId, subtotalMinor, voucherCode);
    if (result.error) return result;
    return {
      subtotalAmount: minorToMoney(subtotalMinor),
      voucherDiscountAmount: minorToMoney(result.discountMinor),
      payableSubtotalAmount: minorToMoney(subtotalMinor - result.discountMinor),
      voucher: { code: result.voucher.code, name: result.voucher.name },
    };
  }
  function quoteRequestHash(input) {
    return crypto.createHash('sha256').update(JSON.stringify({
      shippingRateId: String(input.shippingRateId),
      paymentMethod: input.paymentMethod || 'cash_on_delivery',
      voucherCode: input.voucherCode?.trim().toUpperCase() || null,
      pointsToRedeem: Number(input.pointsToRedeem || 0),
    })).digest('hex');
  }

  function legacyQuoteRequestHash(input) {
    return crypto.createHash('sha256').update(JSON.stringify({
      shippingRateId: String(input.shippingRateId),
      voucherCode: input.voucherCode?.trim().toUpperCase() || null,
      pointsToRedeem: Number(input.pointsToRedeem || 0),
    })).digest('hex');
  }

  function quoteCalculationHash(quote) {
    return crypto.createHash('sha256').update(JSON.stringify(quote)).digest('hex');
  }

  function orderRequestHash(input) {
    return crypto.createHash('sha256').update(JSON.stringify({
      quoteId: input.quoteId,
      shippingRateId: String(input.shippingRateId),
      voucherCode: input.voucherCode?.trim().toUpperCase() || null,
      pointsToRedeem: Number(input.pointsToRedeem || 0),
      address: input.address,
      customerNote: input.customerNote?.trim() || null,
      paymentMethod: input.paymentMethod || 'cash_on_delivery',
    })).digest('hex');
  }

  function legacyOrderRequestHash(input) {
    return crypto.createHash('sha256').update(JSON.stringify({
      quoteId: input.quoteId,
      shippingRateId: String(input.shippingRateId),
      voucherCode: input.voucherCode?.trim().toUpperCase() || null,
      pointsToRedeem: Number(input.pointsToRedeem || 0),
      address: input.address,
      customerNote: input.customerNote?.trim() || null,
    })).digest('hex');
  }

  async function withTransaction(callback) {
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

  async function restoreOrderReservations(connection, order) {
    const [items] = await connection.execute(
      'SELECT variant_id, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id ASC FOR UPDATE',
      [order.id],
    );
    for (const item of items) {
      if (item.variant_id != null) {
        await connection.execute(
          'UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?',
          [item.quantity, item.variant_id],
        );
      }
    }

    if (BigInt(order.points_redeemed || 0) > 0n) {
      await connection.execute(
        'INSERT INTO point_transactions (user_id, order_id, transaction_type, points_delta, description) '
        + 'VALUES (?, ?, ?, ?, ?)',
        [order.user_id, order.id, 'refund', String(order.points_redeemed), 'Hoàn điểm do hủy đơn'],
      );
      await connection.execute(
        'UPDATE users SET points_balance = points_balance + ? WHERE id = ?',
        [String(order.points_redeemed), order.user_id],
      );
    }

    const [voucherUses] = await connection.execute(
      'SELECT user_voucher_id FROM voucher_usages WHERE order_id = ? AND status = ? LIMIT 1 FOR UPDATE',
      [order.id, 'used'],
    );
    await connection.execute(
      'UPDATE voucher_usages SET status = ? WHERE order_id = ? AND status = ?',
      ['reversed', order.id, 'used'],
    );
    if (voucherUses[0]?.user_voucher_id) {
      await connection.execute(
        'UPDATE user_vouchers SET status = ?, redeemed_at = NULL WHERE id = ? AND status = ?',
        ['available', voucherUses[0].user_voucher_id, 'redeemed'],
      );
    }
  }

  async function applyVnpayResult(input) {
    return withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT pt.id AS paymentId, pt.order_id AS orderId, pt.amount, pt.currency, pt.status AS paymentStatus,
          pt.provider_transaction_id AS providerTransactionId, pt.gateway_event_id AS gatewayEventId,
          pt.reconcile_token AS reconcileToken, pt.review_required AS reviewRequired,
          o.user_id AS userId, o.order_number AS orderNumber,
          o.order_status AS orderStatus, o.payment_status AS orderPaymentStatus,
          o.points_redeemed AS pointsRedeemed
         FROM payment_transactions pt JOIN orders o ON o.id = pt.order_id
         WHERE pt.provider = 'vnpay' AND pt.merchant_reference = ? LIMIT 1 FOR UPDATE`,
        [input.merchantReference],
      );
      const payment = rows[0];
      if (!payment) return { error: 'PAYMENT_NOT_FOUND' };
      if (payment.currency !== 'VND' || moneyToMinor(payment.amount).toString() !== String(input.amountMinor)) {
        return { error: 'PAYMENT_AMOUNT_MISMATCH' };
      }

      const clearLease = 'reconcile_lease_expires_at = NULL, reconcile_token = NULL, next_reconcile_at = NULL';
      const eventValues = [input.providerTransactionId || null, input.gatewayEventId || null,
        input.responseCode || null, input.failureCode || null, payment.paymentId];
      if (input.status === 'pending' || input.status === 'not_found') {
        await connection.execute(
          `UPDATE payment_transactions SET response_code = ?, reconcile_lease_expires_at = NULL,
             reconcile_token = NULL, next_reconcile_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE)
           WHERE id = ? AND status = 'pending'`,
          [input.responseCode || input.status, Math.max(1, Math.min(Number(input.retryMinutes) || 2, 60)), payment.paymentId],
        );
        return { orderId: String(payment.orderId), orderNumber: payment.orderNumber, status: 'pending', replayed: false };
      }

      if (input.status === 'succeeded' && payment.paymentStatus === 'succeeded') {
        return { orderId: String(payment.orderId), orderNumber: payment.orderNumber,
          status: 'paid', replayed: true, reviewRequired: Boolean(payment.reviewRequired) };
      }
      if (input.status === 'failed' && ['failed', 'cancelled'].includes(payment.paymentStatus)) {
        return { orderId: String(payment.orderId), orderNumber: payment.orderNumber,
          status: payment.paymentStatus, replayed: true };
      }
      if (input.status === 'failed' && payment.paymentStatus === 'succeeded') {
        return { orderId: String(payment.orderId), orderNumber: payment.orderNumber,
          status: 'paid', replayed: true };
      }

      if (input.status === 'succeeded') {
        const lateSuccess = payment.orderStatus === 'cancelled' || payment.paymentStatus === 'failed'
          || payment.paymentStatus === 'cancelled';
        await connection.execute(
          `UPDATE payment_transactions SET status = 'succeeded', provider_transaction_id = COALESCE(?, provider_transaction_id),
             gateway_event_id = COALESCE(?, gateway_event_id), response_code = ?, failure_message = NULL,
             completed_at = COALESCE(completed_at, CURRENT_TIMESTAMP), review_required = ?, ${clearLease}
           WHERE id = ?`,
          [input.providerTransactionId || null, input.gatewayEventId || null, input.responseCode || '00', lateSuccess, payment.paymentId],
        );
        await connection.execute(
          "UPDATE orders SET payment_status = 'paid' WHERE id = ?", [payment.orderId],
        );
        if (!lateSuccess && payment.orderStatus === 'pending_payment') {
          await connection.execute(
            "UPDATE orders SET order_status = 'pending_confirmation' WHERE id = ?", [payment.orderId],
          );
          await connection.execute(
            `INSERT INTO order_status_history (order_id, changed_by_user_id, previous_status, new_status, note)
             VALUES (?, NULL, 'pending_payment', 'pending_confirmation', 'VNPAY đã xác nhận thanh toán.')`,
            [payment.orderId],
          );
          const [items] = await connection.execute(
            'SELECT variant_id, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id ASC FOR UPDATE',
            [payment.orderId],
          );
          for (const item of items) {
            if (item.variant_id == null) continue;
            const [updated] = await connection.execute(
              'UPDATE cart_items SET quantity = quantity - ? WHERE user_id = ? AND variant_id = ? AND quantity > ?',
              [item.quantity, payment.userId, item.variant_id, item.quantity],
            );
            if (updated.affectedRows === 0) {
              await connection.execute(
                'DELETE FROM cart_items WHERE user_id = ? AND variant_id = ? AND quantity <= ?',
                [payment.userId, item.variant_id, item.quantity],
              );
            }
          }
          await connection.execute('INSERT IGNORE INTO order_confirmation_email_outbox (order_id) VALUES (?)', [payment.orderId]);
        }
        return {
          orderId: String(payment.orderId), orderNumber: payment.orderNumber, status: 'paid',
          replayed: false, reviewRequired: lateSuccess, sendConfirmation: !lateSuccess,
        };
      }

      if (input.status === 'failed') {
        if (payment.paymentStatus !== 'pending') {
          return { orderId: String(payment.orderId), orderNumber: payment.orderNumber, status: payment.paymentStatus, replayed: true };
        }
        await connection.execute(
          `UPDATE payment_transactions SET status = 'failed', provider_transaction_id = COALESCE(?, provider_transaction_id),
             gateway_event_id = COALESCE(?, gateway_event_id), response_code = ?, failure_message = ?,
             completed_at = CURRENT_TIMESTAMP, ${clearLease} WHERE id = ?`,
          eventValues,
        );
        if (payment.orderStatus === 'pending_payment') {
          await restoreOrderReservations(connection, {
            id: payment.orderId, user_id: payment.userId, points_redeemed: payment.pointsRedeemed,
          });
          await connection.execute(
            "UPDATE orders SET order_status = 'cancelled', payment_status = 'failed' WHERE id = ?", [payment.orderId],
          );
          await connection.execute(
            `INSERT INTO order_status_history (order_id, changed_by_user_id, previous_status, new_status, note)
             VALUES (?, NULL, 'pending_payment', 'cancelled', 'VNPAY xác nhận giao dịch không thành công.')`,
            [payment.orderId],
          );
        }
        return { orderId: String(payment.orderId), orderNumber: payment.orderNumber,
          status: 'failed', replayed: false };
      }
      return { error: 'PAYMENT_RESULT_INVALID' };
    });
  }

  async function getPaymentForMember(userId, orderId) {
    const [rows] = await database.execute(
      `SELECT pt.merchant_reference AS merchantReference, pt.amount, pt.currency, pt.status AS paymentStatus,
        pt.expires_at AS expiresAt, pt.vnpay_create_date AS vnpayCreateDate,
        pt.vnpay_expire_date AS vnpayExpireDate, pt.review_required AS reviewRequired,
        o.order_status AS orderStatus, o.payment_status AS orderPaymentStatus, o.order_number AS orderNumber
       FROM orders o JOIN payment_transactions pt ON pt.order_id = o.id AND pt.provider = 'vnpay'
       WHERE o.id = ? AND o.user_id = ? LIMIT 1`, [orderId, userId],
    );
    const row = rows[0];
    return row ? {
      merchantReference: row.merchantReference, amount: String(row.amount), currency: row.currency,
      paymentStatus: row.paymentStatus, orderStatus: row.orderStatus, orderPaymentStatus: row.orderPaymentStatus,
      orderNumber: row.orderNumber, expiresAt: row.expiresAt, vnpayCreateDate: row.vnpayCreateDate,
      vnpayExpireDate: row.vnpayExpireDate, reviewRequired: Boolean(row.reviewRequired),
    } : null;
  }

  async function getPaymentByReference(merchantReference) {
    const [rows] = await database.execute(
      `SELECT CAST(o.id AS CHAR) AS orderId, o.order_number AS orderNumber,
        pt.merchant_reference AS merchantReference, pt.amount, pt.currency,
        pt.status AS paymentStatus, pt.expires_at AS expiresAt,
        pt.vnpay_create_date AS vnpayCreateDate, pt.vnpay_expire_date AS vnpayExpireDate
       FROM payment_transactions pt JOIN orders o ON o.id = pt.order_id
       WHERE pt.provider = 'vnpay' AND pt.merchant_reference = ? LIMIT 1`, [merchantReference],
    );
    const row = rows[0];
    return row ? { ...row, amount: String(row.amount) } : null;
  }

  async function listAdminPayments({ status = '', query = '', limit = 100 } = {}) {
    const bounded = Math.max(1, Math.min(Number(limit) || 100, 250));
    const search = String(query || '').trim().slice(0, 80);
    const [rows] = await database.execute(
      `SELECT CAST(pt.id AS CHAR) AS id, CAST(pt.order_id AS CHAR) AS orderId,
        o.order_number AS orderNumber, o.order_status AS orderStatus,
        o.payment_status AS paymentStatus, pt.provider, pt.merchant_reference AS merchantReference,
        pt.provider_transaction_id AS providerTransactionId, pt.amount, pt.currency, pt.status,
        pt.response_code AS responseCode, pt.failure_message AS failureMessage,
        pt.review_required AS reviewRequired, pt.initiated_at AS initiatedAt, pt.completed_at AS completedAt,
        u.email AS customerEmail, u.full_name AS customerName
       FROM payment_transactions pt JOIN orders o ON o.id = pt.order_id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE (? = '' OR pt.status = ?) AND (? = '' OR o.order_number LIKE ? OR pt.merchant_reference LIKE ?)
       ORDER BY pt.initiated_at DESC, pt.id DESC LIMIT ?`,
      [status, status, search, `%${search}%`, `%${search}%`, bounded],
    );
    return rows.map((row) => ({ ...row, amount: String(row.amount), reviewRequired: Boolean(row.reviewRequired) }));
  }

  async function claimDuePaymentReconciliations(limit = 10) {
    return withTransaction(async (connection) => {
      const bounded = Math.max(1, Math.min(Number(limit) || 10, 50));
      const [rows] = await connection.execute(
        `SELECT pt.id, pt.order_id AS orderId, pt.merchant_reference AS merchantReference,
          pt.vnpay_create_date AS transactionDate, pt.vnpay_expire_date AS expireDate,
          pt.expires_at AS expiresAt, pt.reconcile_attempts AS attempts, o.order_number AS orderNumber
         FROM payment_transactions pt JOIN orders o ON o.id = pt.order_id
         WHERE pt.provider = 'vnpay' AND pt.status = 'pending'
           AND pt.next_reconcile_at <= CURRENT_TIMESTAMP
           AND (pt.reconcile_lease_expires_at IS NULL OR pt.reconcile_lease_expires_at <= CURRENT_TIMESTAMP)
         ORDER BY pt.next_reconcile_at ASC, pt.id ASC LIMIT ? FOR UPDATE SKIP LOCKED`, [bounded],
      );
      const claimed = [];
      for (const row of rows) {
        const token = crypto.randomUUID();
        await connection.execute(
          `UPDATE payment_transactions SET reconcile_attempts = reconcile_attempts + 1,
            reconcile_lease_expires_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 2 MINUTE), reconcile_token = ?
           WHERE id = ? AND status = 'pending'`, [token, row.id],
        );
        claimed.push({ ...row, id: String(row.id), orderId: String(row.orderId), token, attempts: Number(row.attempts) + 1 });
      }
      return claimed;
    });
  }

  async function deferPaymentReconciliation(paymentId, token, retryMinutes = 2) {
    await database.execute(
      `UPDATE payment_transactions SET reconcile_lease_expires_at = NULL, reconcile_token = NULL,
        next_reconcile_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE)
       WHERE id = ? AND status = 'pending' AND reconcile_token = ?`,
      [Math.max(1, Math.min(Number(retryMinutes) || 2, 60)), paymentId, token],
    );
  }

  async function getCheckoutData(executor, userId, input, { lock = false } = {}) {
    const lockSuffix = lock ? ' FOR UPDATE' : '';
    const [users] = await executor.execute(
      'SELECT id, email FROM users WHERE id = ? AND role = ? AND account_status = ? LIMIT 1' + lockSuffix,
      [userId, 'member', 'active'],
    );
    const user = users[0];
    if (!user) return { error: 'MEMBER_NOT_FOUND' };

    const [cartRows] = await executor.execute(
      'SELECT ci.variant_id, ci.quantity, pv.product_id, pv.sku, pv.color_name, pv.color_hex, '
      + 'pv.status AS variant_status, pv.stock_quantity, p.name AS product_name, p.slug AS product_slug, '
      + 'p.status AS product_status, p.warranty_months, '
      + 'CASE WHEN pv.sale_price IS NOT NULL '
      + 'AND (pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP) '
      + 'AND (pv.sale_ends_at IS NULL OR pv.sale_ends_at >= CURRENT_TIMESTAMP) '
      + 'THEN pv.sale_price ELSE pv.price END AS unit_price '
      + 'FROM cart_items ci JOIN product_variants pv ON pv.id = ci.variant_id '
      + 'JOIN products p ON p.id = pv.product_id WHERE ci.user_id = ? ORDER BY pv.id ASC' + lockSuffix,
      [userId],
    );
    if (!cartRows.length) return { error: 'CART_EMPTY' };

    const items = [];
    let subtotalMinor = 0n;
    for (const row of cartRows) {
      const quantity = Number(row.quantity);
      if (row.product_status !== 'active' || row.variant_status !== 'active') {
        return { error: 'CART_ITEM_UNAVAILABLE', variantId: String(row.variant_id) };
      }
      if (quantity > Number(row.stock_quantity)) {
        return { error: 'INSUFFICIENT_STOCK', variantId: String(row.variant_id), available: Number(row.stock_quantity) };
      }
      const item = rowToItem(row);
      subtotalMinor += moneyToMinor(item.lineTotal);
      items.push(item);
    }

    const [rateRows] = await executor.execute(
      'SELECT id, region_code, region_name, shipping_fee FROM shipping_rates '
      + 'WHERE id = ? AND is_active = TRUE '
      + 'AND (valid_from IS NULL OR valid_from <= CURRENT_TIMESTAMP) '
      + 'AND (valid_until IS NULL OR valid_until >= CURRENT_TIMESTAMP) LIMIT 1' + lockSuffix,
      [input.shippingRateId],
    );
    const shippingRate = rateRows[0];
    if (!shippingRate) return { error: 'SHIPPING_RATE_UNAVAILABLE' };
    if (input.address) {
      const code = normalizeRegionCode(shippingRate.region_code);
      const name = normalizeRegionName(shippingRate.region_name);
      const isFallback = code === 'other' || ['other', 'tinhthanhkhac'].includes(name);
      let availableRates = [];
      if (isFallback) {
        [availableRates] = await executor.execute(
          'SELECT id, region_code, region_name FROM shipping_rates '
          + 'WHERE is_active = TRUE AND (valid_from IS NULL OR valid_from <= CURRENT_TIMESTAMP) '
          + 'AND (valid_until IS NULL OR valid_until >= CURRENT_TIMESTAMP)',
        );
      }
      if (!shippingRateMatchesAddress(shippingRate, input.address, availableRates)) {
        return { error: 'SHIPPING_DESTINATION_UNMATCHED' };
      }
    }

    const voucherResult = await calculateVoucher(executor, userId, subtotalMinor, input.voucherCode || '', { lock });
    if (voucherResult.error) return voucherResult;
    const { voucher, userVoucherId } = voucherResult;
    const voucherDiscountMinor = voucherResult.discountMinor;

    const [ruleRows] = await executor.execute(
      'SELECT code, parameters FROM loyalty_rules WHERE code IN (?, ?, ?) AND is_active = TRUE',
      CONFIG_CODES,
    );
    const rules = new Map(ruleRows.map((row) => [row.code, parseJson(row.parameters)]));
    const spendPerPoint = Number(rules.get('order_earn_rate')?.spendPerPoint);
    const discountPerPoint = Number(rules.get('point_discount_value')?.discountPerPoint);
    const redemptionCapPercent = Number(rules.get('redemption_cap')?.percent);
    if (!Number.isSafeInteger(spendPerPoint) || spendPerPoint <= 0
      || !Number.isSafeInteger(discountPerPoint) || discountPerPoint <= 0
      || !Number.isInteger(redemptionCapPercent) || redemptionCapPercent < 1 || redemptionCapPercent > 100) {
      return { error: 'LOYALTY_RULES_UNAVAILABLE' };
    }

    const [balanceRows] = await executor.execute(
      'SELECT COALESCE(SUM(points_delta), 0) AS balance FROM point_transactions WHERE user_id = ?',
      [userId],
    );
    const pointsBalance = BigInt(balanceRows[0]?.balance || 0);
    const eligibleMinor = subtotalMinor - voucherDiscountMinor;
    const maxDiscountMinor = eligibleMinor * BigInt(redemptionCapPercent) / 100n;
    const maxPoints = maxDiscountMinor / (BigInt(discountPerPoint) * 100n);
    const requestedPoints = BigInt(input.pointsToRedeem || 0);
    if (requestedPoints > pointsBalance) return { error: 'INSUFFICIENT_POINTS', pointsBalance: pointsBalance.toString() };
    if (requestedPoints > maxPoints) return { error: 'POINTS_LIMIT_EXCEEDED', maxPoints: maxPoints.toString() };
    const pointsDiscountMinor = requestedPoints * BigInt(discountPerPoint) * 100n;
    const shippingMinor = moneyToMinor(shippingRate.shipping_fee);
    const totalMinor = eligibleMinor - pointsDiscountMinor + shippingMinor;

    return {
      user, items, subtotalMinor, voucherDiscountMinor, pointsDiscountMinor, pointsBalance,
      pointsToRedeem: requestedPoints, shippingMinor, totalMinor, spendPerPoint,
      discountPerPoint, redemptionCapPercent,
      shippingRate: {
        id: String(shippingRate.id),
        regionCode: shippingRate.region_code,
        regionName: shippingRate.region_name,
        fee: minorToMoney(shippingMinor),
      },
      voucher: voucher ? {
        id: String(voucher.id), code: voucher.code, name: voucher.name, userVoucherId,
      } : null,
    };
  }

  function quoteResult(data) {
    const eligibleMinor = data.subtotalMinor - data.voucherDiscountMinor;
    const maxPoints = eligibleMinor * BigInt(data.redemptionCapPercent) / 100n
      / (BigInt(data.discountPerPoint) * 100n);
    return {
      items: data.items,
      subtotalAmount: minorToMoney(data.subtotalMinor),
      voucherDiscountAmount: minorToMoney(data.voucherDiscountMinor),
      pointsDiscountAmount: minorToMoney(data.pointsDiscountMinor),
      pointsToRedeem: data.pointsToRedeem.toString(),
      pointsBalance: data.pointsBalance.toString(),
      maxPointsToRedeem: maxPoints.toString(),
      shippingRate: data.shippingRate,
      totalAmount: minorToMoney(data.totalMinor),
      voucher: data.voucher ? { code: data.voucher.code, name: data.voucher.name } : null,
    };
  }

  async function quote(userId, input) {
    const result = await getCheckoutData(database, userId, input);
    if (result.error) return result;
    const quote = quoteResult(result);
    const quoteId = crypto.randomUUID();
    const [rows] = await database.execute(
      `INSERT INTO checkout_quotes (id, user_id, request_hash, calculation_hash, quote_json, expires_at)
       VALUES (?, ?, ?, ?, CAST(? AS JSON), DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ${QUOTE_LIFETIME_MINUTES} MINUTE))`,
      [quoteId, userId, quoteRequestHash(input), quoteCalculationHash(quote), JSON.stringify(quote)],
    );
    return {
      ...quote,
      quoteId,
      expiresAt: new Date(Date.now() + QUOTE_LIFETIME_MINUTES * 60_000).toISOString(),
    };
  }

  async function createOrder(userId, input) {
    const paymentMethod = input.paymentMethod || 'cash_on_delivery';
    return withTransaction(async (connection) => {
      const [members] = await connection.execute(
        'SELECT id FROM users WHERE id = ? AND role = ? AND account_status = ? LIMIT 1 FOR UPDATE',
        [userId, 'member', 'active'],
      );
      if (!members[0]) return { error: 'MEMBER_NOT_FOUND' };

      const [existingOrders] = await connection.execute(
        `SELECT o.id, o.order_number, o.order_status, o.payment_method, o.payment_status, o.idempotency_hash, cq.quote_json
         FROM orders o LEFT JOIN checkout_quotes cq ON cq.consumed_order_id = o.id
         WHERE o.user_id = ? AND o.idempotency_key = ? LIMIT 1 FOR UPDATE`,
        [userId, input.idempotencyKey],
      );
      if (existingOrders[0]) {
        const existing = existingOrders[0];
        const isLegacyCodReplay = paymentMethod === 'cash_on_delivery'
          && existing.payment_method === 'cash_on_delivery'
          && existing.idempotency_hash === legacyOrderRequestHash(input);
        if (existing.idempotency_hash !== orderRequestHash(input) && !isLegacyCodReplay) {
          return { error: 'IDEMPOTENCY_KEY_REUSED' };
        }
        let paymentAttempt = null;
        if (existing.payment_method === 'vnpay') {
          const [attempts] = await connection.execute(
            `SELECT merchant_reference AS merchantReference, amount, currency, status,
               expires_at AS expiresAt, vnpay_create_date AS vnpayCreateDate,
               vnpay_expire_date AS vnpayExpireDate, review_required AS reviewRequired
             FROM payment_transactions WHERE order_id = ? LIMIT 1 FOR UPDATE`, [existing.id],
          );
          paymentAttempt = attempts[0] || null;
        }
        return {
          id: String(existing.id), orderNumber: existing.order_number,
          status: existing.order_status, paymentMethod: existing.payment_method,
          paymentStatus: existing.payment_status || 'not_required', paymentAttempt,
          ...(parseJson(existing.quote_json) || {}), replayed: true,
        };
      }

      const [quotes] = await connection.execute(
        'SELECT id, user_id, request_hash, calculation_hash, quote_json, '
        + '(expires_at <= CURRENT_TIMESTAMP) AS is_expired '
        + 'FROM checkout_quotes WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
        [input.quoteId, userId],
      );
      const savedQuote = quotes[0];
      if (!savedQuote) return { error: 'CHECKOUT_QUOTE_NOT_FOUND' };
      if (Number(savedQuote.is_expired) === 1) return { error: 'CHECKOUT_QUOTE_EXPIRED' };
      const isLegacyCodQuote = paymentMethod === 'cash_on_delivery'
        && savedQuote.request_hash === legacyQuoteRequestHash(input);
      if (savedQuote.request_hash !== quoteRequestHash(input) && !isLegacyCodQuote) {
        return { error: 'CHECKOUT_QUOTE_MISMATCH' };
      }

      const data = await getCheckoutData(connection, userId, input, { lock: true });
      if (data.error) return data;
      const currentQuote = quoteResult(data);
      if (savedQuote.calculation_hash !== quoteCalculationHash(currentQuote)) return { error: 'CHECKOUT_QUOTE_STALE' };

      const orderNumber = createOrderNumber();
      const address = input.address;
      const isOnlinePayment = paymentMethod === 'vnpay';
      const orderStatus = isOnlinePayment ? 'pending_payment' : 'pending_confirmation';
      const paymentStatus = isOnlinePayment ? 'pending' : 'not_required';
      const [inserted] = await connection.execute(
        'INSERT INTO orders '
        + '(user_id, checkout_quote_id, idempotency_key, idempotency_hash, shipping_rate_id, order_number, order_status, payment_method, payment_status, customer_name, '
        + 'customer_email, customer_phone, shipping_address_line, shipping_ward, shipping_district, '
        + 'shipping_province, subtotal_amount, voucher_discount_amount, points_discount_amount, '
        + 'points_redeemed, shipping_fee_amount, total_amount, customer_note, order_earn_rate_snapshot, '
        + 'point_discount_value_snapshot, redemption_cap_percent_snapshot) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          userId, input.quoteId, input.idempotencyKey, orderRequestHash(input), data.shippingRate.id, orderNumber,
          orderStatus, paymentMethod, paymentStatus, address.recipientName, data.user.email, address.phone, address.addressLine, address.ward || null,
          address.district ?? null, address.province, minorToMoney(data.subtotalMinor),
          minorToMoney(data.voucherDiscountMinor), minorToMoney(data.pointsDiscountMinor),
          data.pointsToRedeem.toString(), minorToMoney(data.shippingMinor), minorToMoney(data.totalMinor),
          input.customerNote || null, data.spendPerPoint, data.discountPerPoint, data.redemptionCapPercent,
        ],
      );
      const orderId = String(inserted.insertId);

      for (const item of data.items) {
        const [stockUpdate] = await connection.execute(
          'UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity >= ?',
          [item.quantity, item.variantId, item.quantity],
        );
        if (stockUpdate.affectedRows !== 1) {
          return { error: 'INSUFFICIENT_STOCK', variantId: item.variantId };
        }
        await connection.execute(
          'INSERT INTO order_items '
          + '(order_id, product_id, variant_id, product_name_snapshot, sku_snapshot, color_name_snapshot, '
          + 'unit_price_snapshot, quantity, line_total, warranty_months_snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [orderId, item.productId, item.variantId, item.productName, item.sku, item.colorName, item.unitPrice, item.quantity, item.lineTotal, item.warrantyMonths],
        );
      }

      if (data.voucher) {
        await connection.execute(
          'INSERT INTO voucher_usages (voucher_id, user_voucher_id, order_id, discount_amount, status) VALUES (?, ?, ?, ?, ?)',
          [data.voucher.id, data.voucher.userVoucherId, orderId, minorToMoney(data.voucherDiscountMinor), 'used'],
        );
        if (data.voucher.userVoucherId) {
          await connection.execute(
            'UPDATE user_vouchers SET status = ?, redeemed_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? AND status = ?',
            ['redeemed', data.voucher.userVoucherId, userId, 'available'],
          );
        }
      }

      if (data.pointsToRedeem > 0n) {
        await connection.execute(
          'INSERT INTO point_transactions (user_id, order_id, transaction_type, points_delta, description) '
          + 'VALUES (?, ?, ?, ?, ?)',
          [userId, orderId, 'redeem', (-data.pointsToRedeem).toString(), 'Dùng điểm khi đặt hàng'],
        );
        await connection.execute(
          'UPDATE users SET points_balance = ? WHERE id = ?',
          [(data.pointsBalance - data.pointsToRedeem).toString(), userId],
        );
      }

      let paymentAttempt = null;
      if (isOnlinePayment) {
        const merchantReference = crypto.randomBytes(16).toString('hex');
        const transactionKey = crypto.randomUUID();
        const createdAt = new Date();
        const expiresAt = new Date(createdAt.getTime() + PAYMENT_LIFETIME_MINUTES * 60_000);
        const vnpayCreateDate = formatVnpayDate(createdAt);
        const vnpayExpireDate = formatVnpayDate(expiresAt);
        await connection.execute(
          `INSERT INTO payment_transactions
             (order_id, provider, merchant_reference, vnpay_create_date, vnpay_expire_date,
              idempotency_key, amount, currency, status, initiated_at, expires_at, next_reconcile_at)
           VALUES (?, 'vnpay', ?, ?, ?, ?, ?, 'VND', 'pending', CURRENT_TIMESTAMP,
              DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ${PAYMENT_LIFETIME_MINUTES} MINUTE),
              DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ${PAYMENT_LIFETIME_MINUTES} MINUTE))`,
          [orderId, merchantReference, vnpayCreateDate, vnpayExpireDate, transactionKey, minorToMoney(data.totalMinor)],
        );
        paymentAttempt = {
          merchantReference,
          amount: minorToMoney(data.totalMinor),
          currency: 'VND',
          status: 'pending',
          expiresAt: expiresAt.toISOString(),
          vnpayCreateDate,
          vnpayExpireDate,
          reviewRequired: false,
        };
      }

      await connection.execute(
        'INSERT INTO order_status_history (order_id, changed_by_user_id, previous_status, new_status, note) '
        + 'VALUES (?, ?, NULL, ?, ?)',
        [orderId, userId, orderStatus, isOnlinePayment ? 'Đặt hàng, chờ thanh toán VNPAY Sandbox' : 'Đặt hàng bằng COD'],
      );
      if (!isOnlinePayment) {
        await connection.execute(
          'INSERT INTO order_confirmation_email_outbox (order_id) VALUES (?)', [orderId],
        );
        await connection.execute('DELETE FROM cart_items WHERE user_id = ?', [userId]);
      }
      const response = {
        id: orderId,
        orderNumber,
        status: orderStatus,
        paymentMethod,
        paymentStatus,
        paymentAttempt,
        ...quoteResult(data),
      };
      await connection.execute(
        'UPDATE checkout_quotes SET consumed_order_id = ? WHERE id = ? AND user_id = ? AND consumed_order_id IS NULL',
        [orderId, input.quoteId, userId],
      );
      return response;
    });
  }

  function foldOrderRows(rows) {
    const byId = new Map();
    for (const row of rows) {
      let order = byId.get(String(row.id));
      if (!order) {
        order = {
          id: String(row.id),
          orderNumber: row.order_number,
          status: row.order_status,
          paymentMethod: row.payment_method,
          paymentStatus: row.payment_status || 'not_required',
          gatewayPaymentStatus: row.gateway_payment_status || null,
          paymentReviewRequired: Boolean(row.payment_review_required),
          customerName: row.customer_name,
          customerEmail: row.customer_email,
          customerPhone: row.customer_phone,
          address: {
            addressLine: row.shipping_address_line,
            ward: row.shipping_ward,
            district: row.shipping_district,
            province: row.shipping_province,
          },
          subtotalAmount: String(row.subtotal_amount),
          voucherDiscountAmount: String(row.voucher_discount_amount),
          pointsDiscountAmount: String(row.points_discount_amount),
          pointsRedeemed: String(row.points_redeemed),
          shippingFeeAmount: String(row.shipping_fee_amount),
          totalAmount: String(row.total_amount),
          customerNote: row.customer_note,
          placedAt: row.placed_at,
          updatedAt: row.updated_at,
          shippingRegion: row.shipping_region,
          items: [],
        };
        byId.set(String(row.id), order);
      }
      if (row.item_id) {
        order.items.push({
          id: String(row.item_id),
          productId: row.product_id == null ? null : String(row.product_id),
          productSlug: row.product_slug,
          variantId: row.variant_id == null ? null : String(row.variant_id),
          productName: row.product_name_snapshot,
          sku: row.sku_snapshot,
          colorName: row.color_name_snapshot,
          unitPrice: String(row.unit_price_snapshot),
          quantity: Number(row.quantity),
          warrantyMonths: Number(row.warranty_months_snapshot || 12),
          lineTotal: String(row.line_total),
          reviewStatus: row.review_status || null,
          reviewRejectionReason: row.review_rejection_reason || null,
          reviewBonusPoints: Number(row.review_bonus_points || 0),
          serialNumbers: Array.isArray(row.serial_numbers)
            ? row.serial_numbers
            : typeof row.serial_numbers === 'string' ? JSON.parse(row.serial_numbers || '[]') : [],
        });
      }
    }
    return [...byId.values()];
  }

  function orderSelectSql(whereClause, limit = 500, { includeSerials = false } = {}) {
    return [
      'SELECT o.id, o.order_number, o.order_status, o.payment_method, o.payment_status, o.customer_name,',
      'o.customer_email, o.customer_phone, o.shipping_address_line, o.shipping_ward,',
      'o.shipping_district, o.shipping_province, o.subtotal_amount, o.voucher_discount_amount,',
      'o.points_discount_amount, o.points_redeemed, o.shipping_fee_amount, o.total_amount,',
      'o.customer_note, o.placed_at, o.updated_at, sr.region_name AS shipping_region,',
      'oi.id AS item_id, oi.product_id, p.slug AS product_slug, oi.variant_id, oi.product_name_snapshot, oi.sku_snapshot,',
      'oi.color_name_snapshot, oi.unit_price_snapshot, oi.quantity, oi.line_total, oi.warranty_months_snapshot,',
      includeSerials
        ? '(SELECT COALESCE(JSON_ARRAYAGG(s.serial_number), JSON_ARRAY()) FROM order_item_serials s WHERE s.order_item_id = oi.id) AS serial_numbers,'
        : 'NULL AS serial_numbers,',
      'pt.status AS gateway_payment_status, pt.review_required AS payment_review_required,',
      'pr.moderation_status AS review_status, pr.rejection_reason AS review_rejection_reason,',
      "COALESCE(pr.review_bonus_points, CAST(JSON_UNQUOTE(JSON_EXTRACT(review_rule.parameters, '$.points')) AS UNSIGNED), 0) AS review_bonus_points",
      'FROM (SELECT o.* FROM orders o ' + whereClause
        + ' ORDER BY o.placed_at DESC, o.id DESC LIMIT ' + Number(limit) + ') o',
      'LEFT JOIN shipping_rates sr ON sr.id = o.shipping_rate_id',
      'LEFT JOIN order_items oi ON oi.order_id = o.id',
      'LEFT JOIN products p ON p.id = oi.product_id',
      "LEFT JOIN payment_transactions pt ON pt.order_id = o.id AND pt.provider = 'vnpay'",
      'LEFT JOIN product_reviews pr ON pr.product_id = oi.product_id AND pr.user_id = o.user_id',
      "LEFT JOIN loyalty_rules review_rule ON review_rule.code = 'review_bonus' AND review_rule.is_active = TRUE",
      'ORDER BY o.placed_at DESC, o.id DESC, oi.id ASC',
    ].join(' ');
  }

  async function listMine(userId) {
    const [rows] = await database.execute(orderSelectSql('WHERE o.user_id = ?'), [userId]);
    return foldOrderRows(rows);
  }

  async function getMine(userId, orderId) {
    const [rows] = await database.execute(orderSelectSql('WHERE o.user_id = ? AND o.id = ?', 1), [userId, orderId]);
    return foldOrderRows(rows)[0] || null;
  }

  async function listAdmin() {
    const [rows] = await database.execute(orderSelectSql('WHERE 1 = 1', 500, { includeSerials: true }));
    return foldOrderRows(rows);
  }

  async function claimOrderConfirmationEmail(orderId) {
    return withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT e.id, e.status, e.attempts,
          (e.available_at <= CURRENT_TIMESTAMP) AS is_available,
          (e.lease_expires_at IS NULL OR e.lease_expires_at <= CURRENT_TIMESTAMP) AS lease_expired,
          o.customer_email, o.customer_name, o.order_number, o.total_amount
         FROM order_confirmation_email_outbox e
         JOIN orders o ON o.id = e.order_id
         WHERE e.order_id = ? LIMIT 1 FOR UPDATE`,
        [orderId],
      );
      const row = rows[0];
      if (!row || row.status === 'sent') return null;
      if (row.status === 'sending' && Number(row.lease_expired) !== 1) return null;
      if (row.status !== 'sending' && Number(row.is_available) !== 1) return null;

      const claimToken = crypto.randomUUID();
      await connection.execute(
        `UPDATE order_confirmation_email_outbox
         SET status = 'sending', attempts = attempts + 1,
             lease_expires_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 2 MINUTE),
             claim_token = ?, last_error_code = NULL
         WHERE id = ? AND status <> 'sent'`,
        [claimToken, row.id],
      );
      const [items] = await connection.execute(
        `SELECT product_name_snapshot, quantity, line_total
         FROM order_items WHERE order_id = ? ORDER BY id ASC`, [orderId],
      );
      return {
        orderId: String(orderId),
        email: row.customer_email,
        fullName: row.customer_name,
        orderNumber: row.order_number,
        totalAmount: String(row.total_amount),
        items: items.map((item) => ({
          productName: item.product_name_snapshot,
          quantity: Number(item.quantity),
          lineTotal: String(item.line_total),
        })),
        attempt: Number(row.attempts) + 1,
        claimToken,
      };
    });
  }

  async function listRetryableOrderConfirmationIds(limit = 10) {
    const maxRows = Math.max(1, Math.min(Number(limit) || 10, 50));
    const [rows] = await database.execute(
      `SELECT order_id FROM order_confirmation_email_outbox
       WHERE (status = 'pending' AND available_at <= CURRENT_TIMESTAMP)
          OR (status = 'sending' AND lease_expires_at <= CURRENT_TIMESTAMP)
       ORDER BY available_at ASC, id ASC LIMIT ?`,
      [maxRows],
    );
    return rows.map((row) => String(row.order_id));
  }

  async function markOrderConfirmationEmailSent(orderId, claimToken) {
    await database.execute(
      `UPDATE order_confirmation_email_outbox
       SET status = 'sent', sent_at = CURRENT_TIMESTAMP,
           lease_expires_at = NULL, claim_token = NULL, last_error_code = NULL
       WHERE order_id = ? AND status = 'sending' AND claim_token = ?`,
      [orderId, claimToken],
    );
  }

  async function markOrderConfirmationEmailFailed(orderId, claimToken, errorCode, retryDelayMinutes) {
    await database.execute(
      `UPDATE order_confirmation_email_outbox
       SET status = 'pending', available_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE),
           lease_expires_at = NULL, claim_token = NULL, last_error_code = ?
       WHERE order_id = ? AND status = 'sending' AND claim_token = ?`,
      [retryDelayMinutes, errorCode, orderId, claimToken],
    );
  }

  async function cancelOrder(orderId, actorUserId, memberOwnerId = null) {
    return changeStatus(orderId, 'cancelled', actorUserId, memberOwnerId);
  }

  async function updateStatus(orderId, status, actorUserId, note) {
    return changeStatus(orderId, status, actorUserId, null, note);
  }

  async function changeStatus(orderId, nextStatus, actorUserId, memberOwnerId, note = null) {
    return withTransaction(async (connection) => {
      const params = memberOwnerId == null ? [orderId] : [orderId, memberOwnerId];
      const ownerClause = memberOwnerId == null ? '' : ' AND user_id = ?';
      const [orders] = await connection.execute(
        'SELECT * FROM orders WHERE id = ?' + ownerClause + ' LIMIT 1 FOR UPDATE',
        params,
      );
      const order = orders[0];
      if (!order) return { error: 'ORDER_NOT_FOUND' };
      if (order.order_status === nextStatus) return { error: 'ORDER_STATUS_UNCHANGED', orderId: String(order.id) };
      if (nextStatus === 'cancelled' && order.payment_method === 'vnpay' && order.payment_status === 'paid') {
        return { error: 'PAYMENT_ALREADY_PAID_CANNOT_CANCEL' };
      }
      if (memberOwnerId != null && nextStatus === 'cancelled' && order.order_status !== 'pending_confirmation') {
        return { error: 'ORDER_CANNOT_BE_CANCELLED' };
      }
      if (!STATUS_TRANSITIONS[order.order_status]?.has(nextStatus)) {
        return { error: nextStatus === 'cancelled' ? 'ORDER_CANNOT_BE_CANCELLED' : 'ORDER_STATUS_TRANSITION_INVALID' };
      }

      if (nextStatus === 'cancelled') {
        await restoreOrderReservations(connection, order);
        await connection.execute(
          'DELETE FROM order_item_serials WHERE order_id = ? AND delivered_at IS NULL', [order.id],
        );
        if (order.payment_method === 'vnpay' && order.payment_status === 'pending') {
          await connection.execute(
            `UPDATE payment_transactions SET status = 'cancelled', response_code = 'MERCHANT_CANCELLED',
              completed_at = CURRENT_TIMESTAMP, reconcile_lease_expires_at = NULL,
              reconcile_token = NULL, next_reconcile_at = NULL
             WHERE order_id = ? AND provider = 'vnpay' AND status = 'pending'`, [order.id],
          );
        }
      }

      if (nextStatus === 'shipped') {
        const [serialCounts] = await connection.execute(
          `SELECT COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = ?), 0) AS required_units,
                  (SELECT COUNT(*) FROM order_item_serials WHERE order_id = ?) AS assigned_units`,
          [order.id, order.id],
        );
        if (Number(serialCounts[0]?.required_units || 0) !== Number(serialCounts[0]?.assigned_units || 0)) {
          return { error: 'WARRANTY_SERIALS_REQUIRED' };
        }
      }

      if (nextStatus === 'delivered') {
        await connection.execute(
          `UPDATE order_item_serials
           SET delivered_at = COALESCE(delivered_at, CURRENT_TIMESTAMP),
               warranty_expires_at = COALESCE(warranty_expires_at,
                 DATE_ADD(CURRENT_TIMESTAMP, INTERVAL warranty_months_snapshot MONTH))
           WHERE order_id = ?`, [order.id],
        );
        const earnRate = BigInt(order.order_earn_rate_snapshot);
        const eligibleMinor = moneyToMinor(order.subtotal_amount) - moneyToMinor(order.voucher_discount_amount);
        const pointsEarned = eligibleMinor / (earnRate * 100n);
        if (pointsEarned > 0n) {
          await connection.execute(
            'INSERT INTO point_transactions (user_id, order_id, transaction_type, points_delta, description) '
            + 'VALUES (?, ?, ?, ?, ?)',
            [order.user_id, order.id, 'earn', pointsEarned.toString(), 'Tích điểm cho đơn hoàn tất'],
          );
        }
        await connection.execute(
          'UPDATE users SET points_balance = points_balance + ?, lifetime_qualifying_spend = lifetime_qualifying_spend + ? WHERE id = ?',
          [pointsEarned.toString(), minorToMoney(eligibleMinor), order.user_id],
        );
        const [tiers] = await connection.execute(
          `SELECT id FROM membership_tiers
           WHERE is_active = TRUE
             AND qualifying_spend_threshold IS NOT NULL
             AND qualifying_spend_threshold <= (
               SELECT lifetime_qualifying_spend FROM users WHERE id = ?
             )
           ORDER BY tier_rank DESC, qualifying_spend_threshold DESC, id DESC
           LIMIT 1`,
          [order.user_id],
        );
        await connection.execute(
          'UPDATE users SET membership_tier_id = ? WHERE id = ?',
          [tiers[0]?.id ?? null, order.user_id],
        );
      }

      await connection.execute(
        "UPDATE orders SET order_status = ?, payment_status = IF(payment_method = 'vnpay' AND ? = 'cancelled' AND payment_status = 'pending', 'cancelled', payment_status) WHERE id = ?",
        [nextStatus, nextStatus, orderId],
      );
      await connection.execute(
        'INSERT INTO order_status_history (order_id, changed_by_user_id, previous_status, new_status, note) VALUES (?, ?, ?, ?, ?)',
        [orderId, actorUserId, order.order_status, nextStatus, note || null],
      );
      return { id: String(orderId), previousStatus: order.order_status, status: nextStatus };
    });
  }

  return {
    applyVnpayResult,
    claimDuePaymentReconciliations,
    cancelOrder,
    claimOrderConfirmationEmail,
    createOrder,
    deferPaymentReconciliation,
    getPaymentForMember,
    getPaymentByReference,
    getMine,
    listAdminPayments,
    listAdmin,
    listMine,
    listRetryableOrderConfirmationIds,
    markOrderConfirmationEmailFailed,
    markOrderConfirmationEmailSent,
    previewVoucher,
    quote,
    updateStatus,
  };
}

module.exports = { createOrdersModel, formatVnpayDate, normalizeRegionName, rowToItem, shippingRateMatchesAddress };
