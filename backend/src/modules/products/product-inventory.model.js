const DEFAULT_MOVEMENT_LIMIT = 100;
const MAX_MOVEMENT_LIMIT = 250;

function createProductInventoryModel(database) {
  return {
    async updateVariant(productId, variantId, changes, actorUserId, stockChangeReason, validateCurrent) {
      const connection = await database.getConnection();
      let transactionStarted = false;

      try {
        await connection.beginTransaction();
        transactionStarted = true;
        const [rows] = await connection.execute(
          `SELECT sku, color_name AS colorName, color_hex AS colorHex,
             price, sale_price AS salePrice,
             DATE_FORMAT(sale_starts_at, '%Y-%m-%dT%H:%i') AS saleStartsAt,
             DATE_FORMAT(sale_ends_at, '%Y-%m-%dT%H:%i') AS saleEndsAt,
             stock_quantity AS stockQuantity
           FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1 FOR UPDATE`,
          [variantId, productId],
        );

        if (!rows[0]) {
          await connection.rollback();
          transactionStarted = false;
          return { notFound: true };
        }

        const previousQuantity = Number(rows[0].stockQuantity);
        const validationError = validateCurrent?.(rows[0]);
        if (validationError) {
          await connection.rollback();
          transactionStarted = false;
          return { validationError };
        }
        const changesStock = changes.stockQuantity !== undefined && Number(changes.stockQuantity) !== previousQuantity;
        if (changesStock && !stockChangeReason) {
          await connection.rollback();
          transactionStarted = false;
          return { reasonRequired: true };
        }

        const columns = {
          sku: 'sku',
          colorName: 'color_name',
          colorHex: 'color_hex',
          price: 'price',
          salePrice: 'sale_price',
          saleStartsAt: 'sale_starts_at',
          saleEndsAt: 'sale_ends_at',
          stockQuantity: 'stock_quantity',
        };
        const sets = [];
        const params = [];
        for (const [field, column] of Object.entries(columns)) {
          if (changes[field] === undefined) continue;
          sets.push(`${column} = ?`);
          const value = changes[field];
          params.push((field === 'saleStartsAt' || field === 'saleEndsAt') && value
            ? `${value.replace('T', ' ')}:00`
            : value);
        }

        if (sets.length) {
          params.push(variantId, productId);
          await connection.execute(
            `UPDATE product_variants SET ${sets.join(', ')} WHERE id = ? AND product_id = ?`,
            params,
          );
        }

        if (changesStock) {
          await connection.execute(
            `INSERT INTO product_stock_movements
               (product_id, variant_id, changed_by_user_id, previous_quantity, new_quantity, reason)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [productId, variantId, actorUserId, previousQuantity, changes.stockQuantity, stockChangeReason],
          );
        }

        await connection.commit();
        transactionStarted = false;
        return { updated: true, stockChanged: changesStock };
      } catch (error) {
        if (transactionStarted) await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },

    async listMovements(limit = DEFAULT_MOVEMENT_LIMIT) {
      const boundedLimit = Math.min(Math.max(Number(limit) || DEFAULT_MOVEMENT_LIMIT, 1), MAX_MOVEMENT_LIMIT);
      const [rows] = await database.execute(
        `SELECT CAST(m.id AS CHAR) AS id,
           CAST(m.product_id AS CHAR) AS productId,
           CAST(m.variant_id AS CHAR) AS variantId,
           CAST(m.changed_by_user_id AS CHAR) AS changedByUserId,
           p.name AS productName, p.slug AS productSlug,
           v.sku, v.color_name AS colorName,
           m.previous_quantity AS previousQuantity, m.new_quantity AS newQuantity,
           m.reason, m.changed_at AS changedAt, u.full_name AS changedByName
         FROM product_stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN product_variants v ON v.id = m.variant_id
         LEFT JOIN users u ON u.id = m.changed_by_user_id
         ORDER BY m.changed_at DESC, m.id DESC LIMIT ?`,
        [boundedLimit],
      );
      return rows.map((row) => ({
        ...row,
        previousQuantity: Number(row.previousQuantity),
        newQuantity: Number(row.newQuantity),
      }));
    },
  };
}

module.exports = { createProductInventoryModel, DEFAULT_MOVEMENT_LIMIT, MAX_MOVEMENT_LIMIT };
