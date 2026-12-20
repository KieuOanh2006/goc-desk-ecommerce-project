const pool = require('../../config/database');
const { createHash, randomUUID } = require('node:crypto');
const { createStudioAssetsModel } = require('../studio-assets/studio-assets.model');
const { createProductModel } = require('../products/product.model');
const { workspaceSchema } = require('../saved-setups/saved-setups.schemas');
const { freezeDefaults } = require('./setup-shares.defaults');
const { createApiError } = require('../../middlewares/error-handler');
const messages = {
  STUDIO_SETUP_NOT_FOUND: 'Không tìm thấy bản thiết kế.',
  STUDIO_SCENE_NOT_FOUND: 'Không tìm thấy khung cảnh đã chọn.',
  STUDIO_ROOM_UNAVAILABLE: 'Phòng thiết kế hiện không khả dụng.',
  STUDIO_PRODUCT_UNAVAILABLE: 'Một sản phẩm trong thiết kế hiện không khả dụng.',
  SETUP_SNAPSHOT_CHANGED: 'Thiết kế đã thay đổi. Hãy tạo lại ảnh xem trước.',
  SETUP_SNAPSHOT_ALREADY_SHARED: 'Bản thiết kế này đã được chia sẻ và hiện không còn công khai.',
  SETUP_SNAPSHOT_TOO_LARGE: 'Dữ liệu thiết kế quá lớn để chia sẻ.',
  SETUP_SHARE_NOT_FOUND: 'Không tìm thấy bài chia sẻ.',
  SETUP_SHARE_INVALID_STATUS: 'Trạng thái bài chia sẻ không cho phép thao tác này.',
  SETUP_SELF_RATING: 'Bạn không thể đánh giá setup của mình.',
};
const fail = (status, code) => { throw createApiError(status, code, messages[code] || 'Không thể xử lý bài chia sẻ.'); };
const json = value => typeof value === 'string' ? JSON.parse(value) : value;
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).filter(key => !['price','basePrice','stockQuantity','effectivePrice','salePrice','saleStartsAt','saleEndsAt','available','createdAt','updatedAt'].includes(key)).sort().map(key => [key, stable(value[key])]));
  return value;
}
function fingerprint(snapshot) { return createHash('sha256').update(JSON.stringify(stable(snapshot))).digest('hex'); }
function orderAssets(ids, fetched) {
  const byId = new Map(fetched.map(asset => [String(asset.id), asset]));
  return ids.map(item => byId.get(String(item.id))).filter(Boolean);
}
function createSetupSharesModel(database = pool) {
  async function transaction(fn) {
    const db = await database.getConnection();
    try { await db.beginTransaction(); const result = await fn(db); await db.commit(); return result; }
    catch (error) { await db.rollback(); throw error; } finally { db.release(); }
  }
  async function source(db, userId, setupId, sceneId) {
    const [rows] = await db.execute('SELECT workspace_state FROM saved_setups WHERE id = ? AND user_id = ? FOR UPDATE', [setupId, userId]);
    if (!rows[0]) fail(404, 'STUDIO_SETUP_NOT_FOUND');
    const workspace = workspaceSchema.parse(json(rows[0].workspace_state));
    const scene = workspace.scenes[sceneId];
    if (!scene) fail(404, 'STUDIO_SCENE_NOT_FOUND');
    const assets = createStudioAssetsModel(db);
    const [rooms] = await db.execute('SELECT id FROM room_templates WHERE slug = ? AND is_active = TRUE', [sceneId]);
    if (!rooms[0]) fail(409, 'STUDIO_ROOM_UNAVAILABLE');
    const room = await assets.findRoom(rooms[0].id, { publicOnly: true }, db);
    const [assetIds] = await db.execute("SELECT id FROM furniture_assets WHERE is_active=TRUE AND renderer_type='procedural' ORDER BY name,id");
    const fetchedAssets = await assets.findFurnitureAssetsByIds(assetIds.map(item => String(item.id)), db);
    const furnitureAssets = freezeDefaults(room, orderAssets(assetIds, fetchedAssets), sceneId);
    const refs = new Map();
    for (const key of Object.keys(scene.products)) {
      const [identity, variantId] = key.split(':'); const slug = identity.split('|').at(-1);
      if (!refs.has(slug)) refs.set(slug, new Set()); refs.get(slug).add(variantId);
    }
    const products = []; const productModels = [];
    for (const [slug, variants] of refs) {
      const product = await createProductModel(db).getProductBySlug(slug);
      if (!product) fail(409, 'STUDIO_PRODUCT_UNAVAILABLE');
      // Public list orders equal product names by model ID ascending; the viewer Map keeps the last procedural model.
      const [models] = await db.execute(`SELECT m.id FROM product_3d_models m
        JOIN products p ON p.id=m.product_id JOIN categories c ON c.id=p.category_id
        WHERE m.product_id=? AND m.is_active=TRUE AND m.renderer_type='procedural'
          AND m.renderer_key=c.slug ORDER BY m.id DESC LIMIT 1`, [product.id]);
      if (!models[0]) fail(409, 'STUDIO_PRODUCT_UNAVAILABLE');
      const model = await assets.findProductModel(models[0].id, { publicOnly: true }, db);
      if (!model) fail(409, 'STUDIO_PRODUCT_UNAVAILABLE');
      model.variants = model.variants.filter(v => variants.has(v.id));
      if (model.variants.length !== variants.size) fail(409, 'STUDIO_PRODUCT_UNAVAILABLE');
      productModels.push(model);
      const colors = product.variants.filter(v => variants.has(v.id)).map(v => ({ id: v.id, variantId: v.id, sku: v.sku, name: v.colorName, hex: v.colorHex, image: v.imageUrl, price: Number(v.effectivePrice), basePrice: Number(v.price), stockQuantity: Number(v.stockQuantity), generated: false }));
      products.push({ id: slug, backendId: product.id, name: product.name, category: model.categoryKey, categoryName: product.categoryName, description: product.shortDescription || '', price: Math.min(...colors.map(v => v.price)), image: colors[0]?.image || '', colors });
    }
    // Only rendering metadata is frozen; catalog timestamps do not identify a scene.
    delete room.createdAt; delete room.updatedAt;
    const snapshot = { version: 1, sceneId, scene, metadata: { rooms: [room], furnitureAssets, productModels }, products };
    if (Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > 1024 * 1024) fail(413, 'SETUP_SNAPSHOT_TOO_LARGE');
    return { setupId: String(setupId), sceneId, snapshot, fingerprint: fingerprint(snapshot) };
  }
  const select = `SELECT s.*, COALESCE((SELECT AVG(stars) FROM setup_ratings r WHERE r.share_id=s.id),0) AS average_rating, (SELECT COUNT(*) FROM setup_ratings r WHERE r.share_id=s.id) AS rating_count FROM setup_shares s`;
  function map(row, privateView = false) {
    const result = { publicId: row.public_id, title: row.title, description: row.description, authorName: row.author_name, previewUrl: '/api/setup-shares/' + row.public_id + '/preview', averageRating: Number(row.average_rating || 0), ratingCount: Number(row.rating_count || 0), createdAt: row.created_at };
    if (privateView) Object.assign(result, { id: String(row.id), status: row.status, moderationReason: row.moderation_reason, moderatedAt: row.moderated_at, moderatedBy: row.moderated_by == null ? null : String(row.moderated_by) });
    return result;
  }
  async function find(publicId) { const [rows] = await database.execute(select + " WHERE s.public_id=? AND s.status='published'", [publicId]); if (!rows[0]) fail(404, 'SETUP_SHARE_NOT_FOUND'); return { row: rows[0], share: map(rows[0]) }; }
  async function list({ limit, cursor, userId, admin, status }) {
    const where = []; const params = [];
    if (userId) { where.push('s.user_id=?'); params.push(userId); }
    else if (!admin) where.push("s.status='published'");
    if (admin && status) { where.push('s.status=?'); params.push(status); }
    if (cursor) { where.push('s.id < ?'); params.push(cursor); }
    const [rows] = await database.execute(select + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY s.id DESC LIMIT ' + (limit + 1), params);
    return { shares: rows.slice(0, limit).map(r => map(r, Boolean(userId || admin))), nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
  }
  async function publish(user, input, imageFile) {
    return transaction(async db => {
      const canonical = await source(db, user.id, input.setupId, input.sceneId);
      if (canonical.fingerprint !== input.fingerprint) fail(409, 'SETUP_SNAPSHOT_CHANGED');
      // Serialize all publications by an owner, including retries across distinct saved setups.
      await db.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [user.id]);
      const [duplicates] = await db.execute(select + ' WHERE s.user_id=? AND s.fingerprint=?', [user.id, canonical.fingerprint]);
      if (duplicates[0]) { if (duplicates[0].status !== 'published') fail(409, 'SETUP_SNAPSHOT_ALREADY_SHARED'); return { share: map(duplicates[0], true), reused: true }; }
      const publicId = randomUUID();
      await db.execute('INSERT INTO setup_shares (public_id,user_id,source_setup_id,scene_id,title,description,author_name,snapshot,fingerprint,image_file) VALUES (?,?,?,?,?,?,?,CAST(? AS JSON),?,?)', [publicId, user.id, input.setupId, input.sceneId, input.title, input.description, user.fullName, JSON.stringify(canonical.snapshot), canonical.fingerprint, imageFile]);
      const [rows] = await db.execute(select + ' WHERE s.public_id=?', [publicId]);
      return { share: map(rows[0], true), reused: false };
    });
  }
  async function change(id, userId, action, reason, admin = false) {
    return transaction(async db => {
      const [rows] = await db.execute('SELECT * FROM setup_shares WHERE id=? FOR UPDATE', [id]); const row = rows[0];
      if (!row || (!admin && String(row.user_id) !== String(userId))) fail(404, 'SETUP_SHARE_NOT_FOUND');
      if ((action === 'restore' && row.status !== 'hidden') || (action !== 'restore' && row.status !== 'published')) fail(409, 'SETUP_SHARE_INVALID_STATUS');
      if (admin) await db.execute('UPDATE setup_shares SET status=?,moderation_reason=?,moderated_by=?,moderated_at=CURRENT_TIMESTAMP WHERE id=?', [action === 'hide' ? 'hidden' : 'published', action === 'hide' ? reason : null, userId, id]);
      else await db.execute("UPDATE setup_shares SET status='withdrawn' WHERE id=?", [id]);
      const [updated] = await db.execute(select + ' WHERE s.id=?', [id]); return map(updated[0], true);
    });
  }
  async function rate(publicId, userId, stars) {
    return transaction(async db => {
      const [rows] = await db.execute('SELECT id,user_id,status FROM setup_shares WHERE public_id=? FOR UPDATE', [publicId]); const row = rows[0];
      if (!row || row.status !== 'published') fail(404, 'SETUP_SHARE_NOT_FOUND');
      if (String(row.user_id) === String(userId)) fail(403, 'SETUP_SELF_RATING');
      await db.execute('INSERT INTO setup_ratings (share_id,user_id,stars) VALUES (?,?,?) ON DUPLICATE KEY UPDATE stars=VALUES(stars),updated_at=CURRENT_TIMESTAMP', [row.id,userId,stars]);
      const [scores] = await db.execute('SELECT AVG(stars) AS averageRating,COUNT(*) AS ratingCount FROM setup_ratings WHERE share_id=?', [row.id]);
      return { rating: stars, averageRating: Number(scores[0].averageRating), ratingCount: Number(scores[0].ratingCount) };
    });
  }
  async function rating(publicId, userId) { const { row } = await find(publicId); const [rows] = await database.execute('SELECT stars FROM setup_ratings WHERE share_id=? AND user_id=?', [row.id,userId]); return rows[0] ? Number(rows[0].stars) : null; }
  async function preview(id) { const [rows] = await database.execute('SELECT image_file FROM setup_shares WHERE id=?', [id]); if (!rows[0]) fail(404, 'SETUP_SHARE_NOT_FOUND'); return rows[0].image_file; }
  return { source: (userId, setupId, sceneId) => transaction(db => source(db,userId,setupId,sceneId)), publish, list, find, change, rate, rating, preview };
}
module.exports = { createSetupSharesModel, fingerprint, orderAssets };
