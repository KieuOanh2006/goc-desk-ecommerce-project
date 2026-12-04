const pool = require('../../config/database');

function moneyToMinor(value) {
  const match = String(value ?? '').match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error('Database returned an invalid monetary amount.');
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0');
}

function minorToMoney(value) {
  const amount = BigInt(value);
  return (amount / 100n).toString() + '.' + (amount % 100n).toString().padStart(2, '0');
}

function createCartModel(database = pool) {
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

  async function lockMember(connection, userId) {
    const [rows] = await connection.execute(
      `SELECT id FROM users WHERE id = ? AND role = 'member' AND account_status = 'active' LIMIT 1 FOR UPDATE`,
      [userId],
    );
    return Boolean(rows[0]);
  }

  async function lockVariant(connection, variantId) {
    const [rows] = await connection.execute(
      `SELECT pv.id, pv.stock_quantity
       FROM product_variants pv JOIN products p ON p.id = pv.product_id
       WHERE pv.id = ? AND pv.status = 'active' AND p.status = 'active'
       LIMIT 1 FOR UPDATE`,
      [variantId],
    );
    return rows[0] || null;
  }

  async function list(userId) {
    const [rows] = await database.execute(
      `SELECT ci.variant_id, ci.quantity, pv.product_id, pv.sku, pv.color_name, pv.color_hex,
         pv.status AS variant_status, pv.stock_quantity, p.name AS product_name, p.slug AS product_slug,
         p.status AS product_status,
         CASE WHEN pv.sale_price IS NOT NULL
             AND (pv.sale_starts_at IS NULL OR pv.sale_starts_at <= CURRENT_TIMESTAMP)
             AND (pv.sale_ends_at IS NULL OR pv.sale_ends_at >= CURRENT_TIMESTAMP)
           THEN pv.sale_price ELSE pv.price END AS unit_price,
         (SELECT pi.image_url FROM product_images pi
          WHERE pi.product_id = p.id AND (pi.variant_id = pv.id OR pi.variant_id IS NULL)
          ORDER BY (pi.variant_id = pv.id) DESC, pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS image_url
       FROM cart_items ci JOIN product_variants pv ON pv.id = ci.variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE ci.user_id = ? ORDER BY ci.created_at ASC, ci.variant_id ASC`,
      [userId],
    );
    let subtotalMinor = 0n;
    let totalQuantity = 0;
    const items = rows.map((row) => {
      const priceMinor = moneyToMinor(row.unit_price);
      const lineMinor = priceMinor * BigInt(row.quantity);
      subtotalMinor += lineMinor;
      totalQuantity += Number(row.quantity);
      return {
        variantId: String(row.variant_id),
        productId: String(row.product_id),
        productSlug: row.product_slug,
        productName: row.product_name,
        sku: row.sku,
        colorName: row.color_name,
        colorHex: row.color_hex,
        quantity: Number(row.quantity),
        unitPrice: minorToMoney(priceMinor),
        lineTotal: minorToMoney(lineMinor),
        stockQuantity: Number(row.stock_quantity),
        imageUrl: row.image_url,
        available: row.product_status === 'active' && row.variant_status === 'active' && Number(row.stock_quantity) > 0,
      };
    });
    return { items, subtotal: minorToMoney(subtotalMinor), totalQuantity };
  }

  async function writeItems(userId, items, { merge = false } = {}) {
    return withTransaction(async (connection) => {
      if (!await lockMember(connection, userId)) return { error: 'MEMBER_NOT_FOUND' };
      const sortedItems = [...items].sort((left, right) => {
        const leftId = BigInt(left.variantId);
        const rightId = BigInt(right.variantId);
        return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
      });
      for (const item of sortedItems) {
        const variant = await lockVariant(connection, item.variantId);
        if (!variant) return { error: 'VARIANT_NOT_AVAILABLE', variantId: item.variantId };
        const [existingRows] = await connection.execute(
          `SELECT quantity FROM cart_items WHERE user_id = ? AND variant_id = ? LIMIT 1 FOR UPDATE`,
          [userId, item.variantId],
        );
        const current = Number(existingRows[0]?.quantity || 0);
        const quantity = merge ? current + item.quantity : item.quantity;
        if (quantity > 99 || quantity > Number(variant.stock_quantity)) {
          return {
            error: 'INSUFFICIENT_STOCK',
            variantId: item.variantId,
            available: Number(variant.stock_quantity),
            current,
          };
        }
        await connection.execute(
          `INSERT INTO cart_items (user_id, variant_id, quantity)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`,
          [userId, item.variantId, quantity],
        );
      }
      return { ok: true };
    });
  }

  async function addItem(userId, variantId, quantity) {
    return writeItems(userId, [{ variantId, quantity }], { merge: true });
  }

  async function merge(userId, items) {
    const combined = new Map();
    for (const item of items) {
      const total = (combined.get(item.variantId) || 0) + item.quantity;
      if (total > 99) return { error: 'INVALID_QUANTITY', variantId: item.variantId };
      combined.set(item.variantId, total);
    }
    return writeItems(userId, [...combined].map(([variantId, quantity]) => ({ variantId, quantity })), { merge: true });
  }

  async function setItem(userId, variantId, quantity) {
    return writeItems(userId, [{ variantId, quantity }]);
  }

  async function removeItem(userId, variantId) {
    return withTransaction(async (connection) => {
      if (!await lockMember(connection, userId)) return { error: 'MEMBER_NOT_FOUND' };
      await connection.execute(
        'DELETE FROM cart_items WHERE user_id = ? AND variant_id = ?',
        [userId, variantId],
      );
      return { ok: true };
    });
  }

  return { addItem, list, merge, removeItem, setItem };
}

module.exports = { createCartModel, minorToMoney, moneyToMinor };
