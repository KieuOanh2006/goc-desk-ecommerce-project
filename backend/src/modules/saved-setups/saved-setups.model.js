const pool = require('../../config/database');

function parseJson(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

function productReferences(workspace) {
  const refs = new Map();
  for (const scene of Object.values(workspace.scenes)) {
    for (const key of Object.keys(scene.products)) {
      const [identity, variantId] = key.split(':');
      const slug = identity.split('|').at(-1);
      refs.set(slug + ':' + variantId, { slug, variantId });
    }
  }
  return [...refs.values()];
}

function createSavedSetupsModel(database = pool) {
  async function verifyProducts(executor, workspace) {
    const refs = productReferences(workspace);
    if (!refs.length) return;
    const ids = [...new Set(refs.map((item) => item.variantId))];
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await executor.execute(
      `SELECT CAST(pv.id AS CHAR) AS variant_id, p.slug AS product_slug
       FROM product_variants pv JOIN products p ON p.id = pv.product_id
       WHERE pv.id IN (${placeholders}) AND pv.status = 'active' AND p.status = 'active'`,
      ids,
    );
    const valid = new Set(rows.map((row) => row.product_slug + ':' + String(row.variant_id)));
    const invalid = refs.find((item) => !valid.has(item.slug + ':' + item.variantId));
    if (invalid) return { error: 'STUDIO_PRODUCT_UNAVAILABLE', productSlug: invalid.slug, variantId: invalid.variantId };
    return null;
  }

  async function writeRows(connection, userId, setupId, workspace) {
    const scene = workspace.scenes[workspace.activeSceneId];
    await connection.execute('DELETE FROM setup_items WHERE saved_setup_id = ?', [setupId]);
    for (const [key, transform] of Object.entries(scene.products)) {
      const variantId = key.slice(key.lastIndexOf(':') + 1);
      await connection.execute(
        'INSERT INTO setup_items (saved_setup_id, variant_id, position_x, position_z, surface_type, rotation) VALUES (?, ?, ?, ?, ?, ?)',
        [setupId, variantId, transform.x, transform.z, transform.surface, transform.rotation],
      );
    }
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
    } finally { connection.release(); }
  }

  async function list(userId) {
    const [rows] = await database.execute(
      `SELECT ss.id, ss.name, ss.room_template_id, rt.name AS room_name, rt.slug AS room_slug,
        ss.created_at, ss.updated_at,
        (SELECT COUNT(*) FROM setup_items si WHERE si.saved_setup_id = ss.id) AS item_count
       FROM saved_setups ss JOIN room_templates rt ON rt.id = ss.room_template_id
       WHERE ss.user_id = ? ORDER BY ss.updated_at DESC, ss.id DESC`,
      [userId],
    );
    return rows.map((row) => ({
      id: String(row.id), name: row.name, sceneId: row.room_slug, roomName: row.room_name,
      itemCount: Number(row.item_count), createdAt: row.created_at, updatedAt: row.updated_at,
    }));
  }

  async function find(userId, setupId) {
    const [rows] = await database.execute(
      `SELECT ss.id, ss.name, ss.workspace_state, rt.slug AS room_slug, rt.name AS room_name,
        ss.created_at, ss.updated_at
       FROM saved_setups ss JOIN room_templates rt ON rt.id = ss.room_template_id
       WHERE ss.id = ? AND ss.user_id = ? LIMIT 1`,
      [setupId, userId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: String(row.id), name: row.name, sceneId: row.room_slug, roomName: row.room_name,
      workspace: parseJson(row.workspace_state), createdAt: row.created_at, updatedAt: row.updated_at,
    };
  }

  async function create(userId, input) {
    return withTransaction(async (connection) => {
      const [users] = await connection.execute(
        `SELECT id FROM users WHERE id = ? AND role = 'member' AND account_status = 'active' LIMIT 1 FOR UPDATE`,
        [userId],
      );
      if (!users[0]) return { error: 'MEMBER_NOT_FOUND' };
      const invalid = await verifyProducts(connection, input.workspace);
      if (invalid) return invalid;
      const [rooms] = await connection.execute(
        'SELECT id FROM room_templates WHERE slug = ? AND is_active = TRUE LIMIT 1 FOR UPDATE',
        [input.workspace.activeSceneId],
      );
      if (!rooms[0]) return { error: 'STUDIO_ROOM_UNAVAILABLE' };
      const [inserted] = await connection.execute(
        'INSERT INTO saved_setups (user_id, room_template_id, name, workspace_state) VALUES (?, ?, ?, CAST(? AS JSON))',
        [userId, rooms[0].id, input.name, JSON.stringify(input.workspace)],
      );
      const setupId = String(inserted.insertId);
      await writeRows(connection, userId, setupId, input.workspace);
      return { id: setupId, name: input.name, sceneId: input.workspace.activeSceneId };
    });
  }

  async function update(userId, setupId, input) {
    return withTransaction(async (connection) => {
      const [setups] = await connection.execute(
        'SELECT id FROM saved_setups WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE', [setupId, userId],
      );
      if (!setups[0]) return { error: 'STUDIO_SETUP_NOT_FOUND' };
      const invalid = await verifyProducts(connection, input.workspace);
      if (invalid) return invalid;
      const [rooms] = await connection.execute(
        'SELECT id FROM room_templates WHERE slug = ? AND is_active = TRUE LIMIT 1 FOR UPDATE',
        [input.workspace.activeSceneId],
      );
      if (!rooms[0]) return { error: 'STUDIO_ROOM_UNAVAILABLE' };
      await connection.execute(
        'UPDATE saved_setups SET name = ?, room_template_id = ?, workspace_state = CAST(? AS JSON) WHERE id = ? AND user_id = ?',
        [input.name, rooms[0].id, JSON.stringify(input.workspace), setupId, userId],
      );
      await writeRows(connection, userId, setupId, input.workspace);
      return { id: String(setupId), name: input.name, sceneId: input.workspace.activeSceneId };
    });
  }

  async function remove(userId, setupId) {
    const [result] = await database.execute('DELETE FROM saved_setups WHERE id = ? AND user_id = ?', [setupId, userId]);
    return result.affectedRows ? { id: String(setupId) } : null;
  }

  return { create, find, list, remove, update };
}

module.exports = { createSavedSetupsModel, productReferences };
